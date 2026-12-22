import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestApp } from '../backend/test-helper.mjs'

// Only the app's Fetch interface is used. No network, credentials or real database.
async function setup(t) {
  const app = await createTestApp()
  t.after(() => app.close())

  async function request(method, path, body, token, status) {
    const headers = {}
    if (body) headers['Content-Type'] = 'application/json'
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await app.fetch(new Request('http://localhost:8787/api' + path, {
      method, headers, body: JSON.stringify(body),
    }), '127.0.0.1')
    const action = method + ' ' + path
    if (status) assert.equal(res.status, status, action)
    else assert.ok(res.ok, action + ' failed with ' + res.status)
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/, action)
    if (token || path === '/login') {
      assert.match(res.headers.get('cache-control') ?? '', /no-store/, action)
    }
    const data = await res.json()
    if (!res.ok) assert.deepEqual(Object.keys(data), ['error'], action)
    return data
  }

  const session = await request('POST', '/login', { username: app.username, password: app.password })
  assert.ok(session.token)
  return {
    visitor: (method, path, body, status) => request(method, path, body, undefined, status),
    editor: (method, path, body, status) => request(method, path, body, session.token, status),
  }
}

function post(type, published = false) {
  return {
    type, published,
    title: 'Campus finance ' + type,
    summary: 'Notes for the introductory session.',
    body: 'Understanding a business.\n\nA short exercise in valuation.',
    author: 'Finance Club',
    link: 'https://example.org/notes',
  }
}
function event() {
  return {
    ...post('event', true),
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    venue: 'Lecture Hall 1', capacity: 2, registrationOpen: true,
  }
}

test('public visibility follows the editor through draft, publication, revision, withdrawal and deletion', async t => {
  const { visitor, editor } = await setup(t)
  for (const type of ['blog', 'report', 'writeup']) {
    const draft = post(type)
    const { post: { id } } = await editor('POST', '/admin/posts', draft)
    const path = '/posts/' + id
    const inFeed = async () => (await visitor('GET', '/posts')).posts.some(x => x.id === id)
    assert.equal(await inFeed(), false)
    await visitor('GET', path, undefined, 404)
    assert.ok((await editor('GET', '/admin/posts')).posts.some(x => x.id === id))

    const published = { ...draft, published: true }
    await editor('PUT', '/admin' + path, published)
    assert.equal(await inFeed(), true)
    const { post: article } = await visitor('GET', path)
    for (const [key, value] of Object.entries(published)) assert.equal(article[key], value, key)

    const revision = { ...published, title: 'New title' }
    await editor('PUT', '/admin' + path, revision)
    assert.equal((await visitor('GET', path)).post.title, revision.title)
    await editor('PUT', '/admin' + path, { ...revision, published: false })
    assert.equal(await inFeed(), false)
    await visitor('GET', path, undefined, 404)
    await editor('DELETE', '/admin' + path)
    assert.ok(!(await editor('GET', '/admin/posts')).posts.some(x => x.id === id))
  }
})

test('editor actions require a session, and signing out ends its access', async t => {
  const { visitor, editor } = await setup(t)
  const draft = post('blog')
  const { post: { id } } = await editor('POST', '/admin/posts', draft)
  const posts = '/admin/posts'
  await visitor('GET', posts, undefined, 401)
  await visitor('POST', posts, draft, 401)
  await visitor('PUT', posts + '/' + id, draft, 401)
  await visitor('DELETE', posts + '/' + id, undefined, 401)
  assert.ok((await editor('GET', posts)).posts.some(x => x.id === id))
  await editor('POST', '/logout')
  await editor('GET', posts, undefined, 401)
})

test('event seats are counted once, attendee data stays private, and attendance can be corrected', async t => {
  const { visitor, editor } = await setup(t)
  const details = event()
  const { post: { id } } = await editor('POST', '/admin/posts', details)
  const path = '/posts/' + id
  const roster = '/admin' + path + '/registrations'
  const first = { name: 'Test attendee', email: 'attendee@example.org' }
  const second = { name: 'Other student', email: 'student@example.org' }
  const third = { name: 'Third participant', email: 'third@example.org' }
  const register = (data, status) => visitor('POST', path + '/register', data, status)

  assert.deepEqual(await register(first), { ok: true })
  await register({ ...first, email: first.email.toUpperCase() }, 409)
  await editor('PUT', '/admin' + path, { ...details, registrationOpen: false })
  await register(second, 409)
  await editor('PUT', '/admin' + path, details)
  await register(second)
  await register(third, 409)
  await editor('PUT', '/admin' + path, { ...details, capacity: 1 }, 409)
  await editor('PUT', '/admin' + path, post('writeup', true), 409)
  const detail = await visitor('GET', path)
  assert.equal(detail.post.registrationCount, 2)
  assert.equal(detail.post.capacity, 2)
  const feed = await visitor('GET', '/posts')
  for (const value of [first.name, first.email, second.name, second.email]) {
    assert.ok(!JSON.stringify([detail, feed]).includes(value))
  }
  await visitor('GET', roster, undefined, 401)
  const attendees = async () => (await editor('GET', roster)).registrations
  const list = await attendees()
  assert.equal(list.length, 2)
  const row = list.find(x => x.email === first.email)
  assert.equal(row.name, first.name)
  assert.equal(row.checkedIn, false)
  const checkIn = roster + '/' + row.id
  await visitor('PATCH', checkIn, { checkedIn: true }, 401)
  for (const checkedIn of [true, false]) {
    await editor('PATCH', checkIn, { checkedIn })
    const current = await attendees()
    assert.equal(current.find(x => x.id === row.id).checkedIn, checkedIn)
    assert.equal(current.find(x => x.email === second.email).checkedIn, false)
  }
  await editor('PUT', '/admin' + path, { ...details, published: false, capacity: 3 })
  await register(third, 404)
  assert.equal((await attendees()).length, 2)
})
