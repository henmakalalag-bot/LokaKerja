import test from 'node:test';
import assert from 'node:assert/strict';
import { enqueueMutation, type OfflineMutation } from './offlineQueue';

test('enqueueMutation coalesces repeated updates to the same document', () => {
  const m1: OfflineMutation = {
    id: '1',
    collection: 'documents',
    action: 'update',
    docId: 'doc_1',
    payload: { title: 'Draft 1', version: 2 },
    createdAt: 100,
  };
  const m2: OfflineMutation = {
    id: '2',
    collection: 'documents',
    action: 'update',
    docId: 'doc_1',
    payload: { title: 'Draft Final', wordHtml: '<p>Halo</p>' },
    createdAt: 200,
  };
  const queue = enqueueMutation(enqueueMutation([], m1), m2);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].payload.title, 'Draft Final');
  assert.equal(queue[0].payload.version, 2);
  assert.equal(queue[0].payload.wordHtml, '<p>Halo</p>');
});

test('enqueueMutation cancels create+delete pairs without server call', () => {
  const c: OfflineMutation = {
    id: '1',
    collection: 'tasks',
    action: 'create',
    docId: 'task_temp',
    payload: { title: 'Sementara' },
    createdAt: 100,
  };
  const d: OfflineMutation = {
    id: '2',
    collection: 'tasks',
    action: 'delete',
    docId: 'task_temp',
    payload: {},
    createdAt: 200,
  };
  const queue = enqueueMutation(enqueueMutation([], c), d);
  assert.equal(queue.length, 0);
});

test('enqueueMutation replaces existing update with delete', () => {
  const u: OfflineMutation = {
    id: '1',
    collection: 'tasks',
    action: 'update',
    docId: 'task_1',
    payload: { status: 'done' },
    createdAt: 100,
  };
  const d: OfflineMutation = {
    id: '2',
    collection: 'tasks',
    action: 'delete',
    docId: 'task_1',
    payload: {},
    createdAt: 200,
  };
  const queue = enqueueMutation(enqueueMutation([], u), d);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].action, 'delete');
});
