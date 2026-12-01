const test = require('node:test');
const assert = require('node:assert/strict');

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

let state = {
  crewType: 'CREW_STORE',
  assignmentKind: 'STORE',
  locationKind: 'STORE',
  isEvent: false,
  openLog: null,
  deadDevicePhotoUrl: null,
};

const db = {
  from(table) {
    let mutation = null;
    const result = () => {
      if (table === 'crew') {
        return {
          data: {
            id: id(2),
            crew_type: state.crewType,
            assignment_kind: state.assignmentKind,
            status: 'ACTIVE',
            attendance_location_mode: 'ASSIGNED',
          },
          error: null,
        };
      }
      if (table === 'attendance_logs') {
        if (mutation) {
          if (mutation.dead_device_photo_url) state.deadDevicePhotoUrl = mutation.dead_device_photo_url;
          return { data: { id: id(5), ...state.openLog, ...mutation }, error: null };
        }
        return {
          data: state.openLog
            ? {
                ...state.openLog,
                dead_device_photo_url: state.deadDevicePhotoUrl,
                crew: {
                  user_id: id(1),
                  crew_type: state.crewType,
                  assignment_kind: state.assignmentKind,
                },
                store_assignment: state.isEvent ? null : { store: { name: 'Lokasi Uji', location_kind: state.locationKind } },
                event_assignment: state.isEvent ? { event: { id: id(6), event_name: 'Event Uji' } } : null,
                store_schedule: state.isEvent ? null : { start_time: '00:00', end_time: '23:59' },
                event_schedule: state.isEvent ? { start_time: '00:00', end_time: '23:59' } : null,
              }
            : null,
          error: null,
        };
      }
      if (table === 'store_assignments') {
        return { data: { store: { latitude: -6.9, longitude: 107.6, radius_meters: 100, location_kind: state.locationKind } }, error: null };
      }
      if (table === 'event_assignments') {
        return { data: { event: { event_locations: [{ latitude: -6.9, longitude: 107.6, radius_meters: 100 }] } }, error: null };
      }
      if (table === 'store_schedules' || table === 'event_schedules') {
        return { data: { schedule_date: today, start_time: '00:00', end_time: '23:59', overtime_preapproved: false }, error: null };
      }
      if (table === 'permissions') return { data: null, error: null };
      return { data: [], error: null };
    };
    const q = {
      select() { return q; },
      eq() { return q; },
      not() { return q; },
      is() { return q; },
      gte() { return q; },
      lte() { return q; },
      in() { return q; },
      order() { return q; },
      limit() { return q; },
      update(v) { mutation = v; return q; },
      single: async () => result(),
      maybeSingle: async () => result(),
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
    };
    return q;
  },
};

for (const [file, value] of [
  ['../src/config/supabaseClient', db],
  ['../src/utils/signedUrl', { buildAttendanceKey: () => 'attendance/dead.jpg', uploadPrivateObject: async () => {} }],
  ['../src/utils/imageCompression', { compressAttendancePhoto: async b => b }],
]) {
  const p = require.resolve(file);
  require.cache[p] = { id: p, filename: p, loaded: true, exports: value };
}

const controller = require('../src/modules/attendance/attendance.controller');

async function call(action, { role = 'CREW_STORE', body = { latitude: -6.9, longitude: 107.6 }, file = true } = {}) {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await controller[action](
    { user: { id: id(1) }, role, params: { id: id(5) }, body, file: file ? { buffer: Buffer.from('photo') } : null },
    res,
    err => { res.statusCode = err.status || 500; res.body = { message: err.message }; },
  );
  return res;
}

function makeOpenLog({ isEvent = false } = {}) {
  return {
    id: id(5),
    crew_id: id(2),
    attendance_date: today,
    check_in: new Date().toISOString(),
    check_out: null,
    store_assignment_id: isEvent ? null : id(3),
    store_schedule_id: isEvent ? null : id(4),
    event_assignment_id: isEvent ? id(3) : null,
    event_schedule_id: isEvent ? id(4) : null,
  };
}

test('dead device photo is required only for crew at STORE, never for office or event', async () => {
  // 1. CREW_STORE di STORE: wajib foto matikan device sebelum check-out
  state = { crewType: 'CREW_STORE', assignmentKind: 'STORE', locationKind: 'STORE', isEvent: false, openLog: makeOpenLog(), deadDevicePhotoUrl: null };
  let t = await call('today', { role: 'CREW_STORE' });
  assert.equal(t.statusCode, 200);
  assert.equal(t.body.requiresDeadDevicePhoto, true);
  assert.equal(t.body.context.locationKind, 'STORE');

  let out = await call('checkOut', { role: 'CREW_STORE' });
  assert.equal(out.statusCode, 422);

  let up = await call('uploadDeadDevicePhoto', { role: 'CREW_STORE', body: { note: 'Booth mati' } });
  assert.equal(up.statusCode, 200);
  assert.equal(up.body.dead_device_photo_url, 'attendance/dead.jpg');

  out = await call('checkOut', { role: 'CREW_STORE' });
  assert.equal(out.statusCode, 200);

  // 2. CREW_STORE di OFFICE (Kantor): tidak perlu foto matikan device
  state = { crewType: 'CREW_STORE', assignmentKind: 'OFFICE', locationKind: 'OFFICE', isEvent: false, openLog: makeOpenLog(), deadDevicePhotoUrl: null };
  t = await call('today', { role: 'CREW_STORE' });
  assert.equal(t.statusCode, 200);
  assert.equal(t.body.requiresDeadDevicePhoto, false);
  assert.equal(t.body.context.locationKind, 'OFFICE');

  up = await call('uploadDeadDevicePhoto', { role: 'CREW_STORE', body: {} });
  assert.equal(up.statusCode, 422);

  out = await call('checkOut', { role: 'CREW_STORE' });
  assert.equal(out.statusCode, 200);

  // 3. Staff Kantor (OFFICE_STAFF, HEAD_OFFICE, PRODUCTION_STAFF) & HEAD_STORE: tidak perlu
  for (const role of ['OFFICE_STAFF', 'HEAD_OFFICE', 'PRODUCTION_STAFF', 'HEAD_STORE']) {
    state = { crewType: 'CREW_STORE', assignmentKind: 'STORE', locationKind: 'STORE', isEvent: false, openLog: makeOpenLog(), deadDevicePhotoUrl: null };
    t = await call('today', { role });
    assert.equal(t.body.requiresDeadDevicePhoto, false, role);
    out = await call('checkOut', { role });
    assert.equal(out.statusCode, 200, role);
  }

  // 4. CREW_EVENT: tidak perlu foto matikan device
  state = { crewType: 'CREW_EVENT', assignmentKind: 'EVENT', locationKind: 'EVENT', isEvent: true, openLog: makeOpenLog({ isEvent: true }), deadDevicePhotoUrl: null };
  t = await call('today', { role: 'CREW_EVENT' });
  assert.equal(t.statusCode, 200);
  assert.equal(t.body.requiresDeadDevicePhoto, false);
  assert.equal(t.body.context.locationKind, 'EVENT');

  out = await call('checkOut', { role: 'CREW_EVENT' });
  assert.equal(out.statusCode, 200);
});
