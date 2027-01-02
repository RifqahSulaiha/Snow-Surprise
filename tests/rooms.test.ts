import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as rooms from '../lib/server-rooms.js';

const MINUTE = 60_000;

async function createRoom(roomName: string, maxMembers = 2) {
  const res = await rooms.handleCreateRoom({ name: 'Host', roomName, maxMembers });
  assert.equal(res.status, 201);
  const room = res.body.room as rooms.PublicRoomSnapshot;
  return { code: room.code, id: res.body.playerId as string, token: res.body.sessionToken as string };
}

async function joinRoom(roomCode: string) {
  const res = await rooms.handleJoinRoom({ name: 'Guest', roomCode });
  return { res, id: res.body.playerId as string, token: res.body.sessionToken as string };
}

async function goSilent(code: string, playerId: string, ms = 10 * MINUTE) {
  const room = await rooms.getRoomByCode(code);
  const member = room?.members.find((m) => m.id === playerId);
  assert.ok(member);
  member.lastSeenAt = Date.now() - ms;
}

beforeEach(() => {
  delete process.env.MONGODB_URI;
  (globalThis as { __snowSurpriseMemoryRooms?: unknown }).__snowSurpriseMemoryRooms = undefined;
});

test('a silent player gives up their slot', async () => {
  const host = await createRoom('Slots');
  const ghost = await joinRoom(host.code);
  await goSilent(host.code, ghost.id);

  const again = await joinRoom(host.code);

  assert.equal(again.res.status, 200);
  const room = await rooms.getRoomByCode(host.code);
  assert.deepEqual(room?.members.map((m) => m.id), [host.id, again.id]);
});

test('a heartbeat hands the room over when the host is silent', async () => {
  const host = await createRoom('Handover');
  const guest = await joinRoom(host.code);
  await goSilent(host.code, host.id);

  const beat = await rooms.handleAuthenticatedRoomAction('heartbeat', {}, guest.token);

  assert.equal(beat.status, 200);
  const room = await rooms.getRoomByCode(host.code);
  assert.equal(room?.hostId, guest.id);
  assert.deepEqual(room?.members.map((m) => [m.id, m.isHost]), [[guest.id, true]]);
});

test('a heartbeat keeps a player in the room', async () => {
  const host = await createRoom('Alive', 3);
  await goSilent(host.code, host.id, 80_000);
  await rooms.handleAuthenticatedRoomAction('heartbeat', {}, host.token);

  await joinRoom(host.code);

  const room = await rooms.getRoomByCode(host.code);
  assert.equal(room?.hostId, host.id);
  assert.equal(room?.members.length, 2);
});

test('an abandoned room is not listed and frees its name', async () => {
  const host = await createRoom('Reusable');
  await goSilent(host.code, host.id);

  assert.deepEqual(await rooms.listOpenRooms(), []);
  await createRoom('Reusable');
});

test('abandoned rooms do not use up the room cap', async () => {
  for (let i = 0; i < rooms.MAX_ROOMS; i++) {
    const r = await createRoom(`Room ${i}`);
    await goSilent(r.code, r.id);
  }
  await createRoom('One more');
});

test('an abandoned room cannot be joined', async () => {
  const host = await createRoom('Empty', 3);
  await goSilent(host.code, host.id);
  assert.equal((await joinRoom(host.code)).res.status, 404);
});

test('room creation is limited per IP', () => {
  const allowed = Array.from({ length: 30 }, () => rooms.checkCreateRateLimit('203.0.113.1'));
  assert.equal(allowed.filter(Boolean).length, 10);
  assert.equal(rooms.checkCreateRateLimit('203.0.113.2'), true);
});

test('room with password requires matching password to join by name and hides hash', async () => {
  const created = await rooms.handleCreateRoom({
    name: 'Host',
    roomName: 'Secret Cabin',
    password: 'frost',
    maxMembers: 2,
  });
  assert.equal(created.status, 201);
  const snap = created.body.room as rooms.PublicRoomSnapshot & Record<string, unknown>;
  assert.equal(snap.hasPassword, true);
  assert.equal('passwordHash' in snap, false);
  assert.equal('passwordSalt' in snap, false);

  const openList = await rooms.listOpenRooms();
  assert.equal(openList[0]?.hasPassword, true);

  const noPw = await rooms.handleJoinRoom({ name: 'Guest', roomName: 'Secret Cabin' });
  assert.equal(noPw.status, 401);
  assert.equal(noPw.body.passwordRequired, true);
  assert.equal(noPw.body.roomName, 'Secret Cabin');
  assert.equal(noPw.body.roomCode, snap.code);

  const wrongPw = await rooms.handleJoinRoom({
    name: 'Guest',
    roomName: 'secret cabin',
    password: 'wrong',
  });
  assert.equal(wrongPw.status, 403);
  assert.equal(wrongPw.body.passwordRequired, true);
  assert.equal(wrongPw.body.roomName, 'Secret Cabin');

  const ok = await rooms.handleJoinRoom({
    name: 'Guest',
    roomName: 'secret cabin',
    password: 'frost',
  });
  assert.equal(ok.status, 200);

  const fullLocked = await rooms.handleJoinRoom({ name: 'Extra', roomName: 'Secret Cabin' });
  assert.equal(fullLocked.status, 409);
});

test('room without password lets anyone join up to selected maxMembers', async () => {
  const created = await rooms.handleCreateRoom({
    name: 'Host',
    roomName: 'Open Igloo',
    maxMembers: 3,
  });
  assert.equal(created.status, 201);
  assert.equal((created.body.room as rooms.PublicRoomSnapshot).hasPassword, false);

  const guest1 = await rooms.handleJoinRoom({
    name: 'Guest 1',
    roomName: 'open igloo',
  });
  assert.equal(guest1.status, 200);

  const guest2 = await rooms.handleJoinRoom({
    name: 'Guest 2',
    roomName: 'Open Igloo',
  });
  assert.equal(guest2.status, 200);

  const guest3 = await rooms.handleJoinRoom({
    name: 'Guest 3',
    roomName: 'Open Igloo',
  });
  assert.equal(guest3.status, 409);
});

test('unique player name claim rejects duplicates and locks permanently per device', async () => {
  const first = await rooms.handleClaimPlayerName({
    name: 'FrostNova',
    deviceId: 'dev-unique-test-1',
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.name, 'FrostNova');
  assert.equal(first.body.locked, true);

  const duplicate = await rooms.handleClaimPlayerName({
    name: 'frostnova',
    deviceId: 'dev-unique-test-2',
  });
  assert.equal(duplicate.status, 409);

  // Same device trying to rename keeps original static name
  const renameAttempt = await rooms.handleClaimPlayerName({
    name: 'OtherName',
    deviceId: 'dev-unique-test-1',
  });
  assert.equal(renameAttempt.status, 200);
  assert.equal(renameAttempt.body.name, 'FrostNova');

  const second = await rooms.handleClaimPlayerName({
    name: 'GlacierFox',
    deviceId: 'dev-unique-test-2',
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.name, 'GlacierFox');
});

test('joining a room rejects duplicate active player name', async () => {
  const created = await rooms.handleCreateRoom({
    name: 'AlphaHero',
    roomName: 'Name Guard Room',
    maxMembers: 4,
  });
  assert.equal(created.status, 201);

  const dupJoin = await rooms.handleJoinRoom({
    name: 'alphahero',
    roomName: 'Name Guard Room',
  });
  assert.equal(dupJoin.status, 409);
});
