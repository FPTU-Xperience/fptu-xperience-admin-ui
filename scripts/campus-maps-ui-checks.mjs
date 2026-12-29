import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function checkCampusMaps({ open, evaluate, delay, call, directory, ws }) {
  for (const [actor, start, route, width] of [
    ['staff', '/ctsv/work', '/ctsv/activities?view=campus-maps', 390],
    ['admin', '/admin/accounts', '/admin/configuration?view=campus-maps', 1280],
  ]) {
    await open(start, actor, width);
    await evaluate(`
      data['/api/v1/student-affairs/campuses'] = {
        actorId: 1, campusCode: 'HCM', canSelectCampus: ${actor === 'admin'},
        campuses: [{ code: 'HCM', name: 'TP. Hồ Chí Minh' }],
      };
      data['/api/activity-bookings/campuses/HCM/catalog'] = {
        layouts: [{ building: 'Tòa A', floor: '1', imageUrl: 'data:image/svg+xml,' +
          encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"/>') }],
        venues: [{ id: 1, code: 'A101', name: 'Phòng A101', building: 'Tòa A', floor: '1', planX: 50, planY: 50 }],
        attendanceLocations: { '': { latitude: 10, longitude: 106 } },
      };
    `);
    await open(route, actor, width, '', true);
    const page = await evaluate(`({
      sections: [...document.querySelectorAll('main .booking-admin-maps h3')].map(el => el.textContent.trim()),
      buttons: [...document.querySelectorAll('main .booking-admin-maps button')].map(el => el.textContent.trim()),
      hasRoom: Boolean(document.querySelector('main button[aria-label="Chỉnh sửa Phòng A101"]')),
    })`);
    assert.ok(page.sections.includes('Sơ đồ campus'), route);
    assert.ok(page.sections.includes('Sơ đồ HCM có sẵn'), route);
    assert.ok(page.buttons.includes('Thêm sơ đồ tầng'), route);
    assert.equal(page.sections.includes('Tọa độ điểm danh'), actor === 'admin', route);
    assert.equal(page.buttons.includes('Thêm cơ sở'), actor === 'admin', route);
    assert.equal(page.hasRoom, true, route);

    await evaluate(`document.querySelector('main button[aria-label="Chỉnh sửa Phòng A101"]').click()`);
    assert.equal(await evaluate(`document.querySelector('dialog[open] input[name="code"]')?.value`), 'A101', route);
    if (actor === 'staff') {
      const image = `document.querySelector('dialog[open] .booking-admin-plan img')`;
      const dialogButton = (label) => `[...document.querySelectorAll('dialog[open] button')].find(button => button.textContent.trim() === '${label}')`;
      await evaluate(`${dialogButton('Vẽ vùng phòng')}.click()`);
      const bounds = await evaluate(`(() => {
        const img = ${image};
        img.scrollIntoView({ block: 'center', behavior: 'instant' });
        window.__planDragStarts = 0;
        img.addEventListener('dragstart', () => { window.__planDragStarts++; });
        return img.getBoundingClientRect().toJSON();
      })()`);
      const move = async (x, y, down = false) => call('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x, y, buttons: down ? 1 : 0,
      });
      const mouse = async (type, x, y) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      const startX = Math.round(bounds.x + bounds.width * .25);
      const startY = Math.round(bounds.y + bounds.height * .25);
      const endX = Math.round(bounds.x + bounds.width * .75);
      const endY = Math.round(bounds.y + bounds.height * .75);
      await move(startX, startY);
      await mouse('mousePressed', startX, startY);
      await move(endX, endY, true);
      await mouse('mouseReleased', endX, endY);
      assert.equal(await evaluate(`window.__planDragStarts`), 0, 'The browser must not drag the image');
      const vertexCount = () => evaluate(`document.querySelectorAll('dialog[open] .booking-admin-plan-areas circle').length`);
      assert.equal(await vertexCount(), 0, 'A drag must not add a vertex');
      for (const [x, y] of [[startX, startY], [endX, startY], [endX, endY]]) {
        await move(x, y);
        await mouse('mousePressed', x, y);
        await mouse('mouseReleased', x, y);
      }
      assert.equal(await vertexCount(), 3, 'A click on each corner must add a vertex');
      await evaluate(`${dialogButton('Dùng vùng này')}.click()`);
      assert.equal(await evaluate(`Boolean(document.querySelector('dialog[open] .booking-admin-plan-areas polygon'))`), true);
      await evaluate(`${dialogButton('Bỏ vùng phòng')}.click()`);
      await evaluate(`${image}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      const pin = await evaluate(`(() => { const rect = ${image}.getBoundingClientRect();
        return { x: Math.round(rect.x + rect.width * .8), y: Math.round(rect.y + rect.height * .2) }; })()`);
      await move(pin.x, pin.y);
      await mouse('mousePressed', pin.x, pin.y);
      await mouse('mouseReleased', pin.x, pin.y);
      assert.ok(await evaluate(`Number(document.querySelector('dialog[open] input[name=planX]').value) >= 79`), 'Clicking in pin mode must update the position');
      console.log('PASS floor plan: native image drag blocked, drags add no vertex, clicks draw a region and place a pin');
    }
  }
  console.log('PASS campus maps and room editing for CTSV and system admins; attendance controls only in system configuration');

  const route = '/ctsv/activities?view=campus-maps';
  const catalog = '/api/activity-bookings/campuses/HCM/catalog';
  const layout = '/api/activity-bookings/campuses/HCM/layout';
  const click = (label, scope = 'main') => evaluate(`
    [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(button => button.textContent.trim() === ${JSON.stringify(label)}).click()
  `);
  const fill = (name, value) => evaluate(`(() => {
    const input = document.querySelector('dialog[open] input[name=${name}]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const current = (expression) => evaluate(`(() => { const dialog = document.querySelector('dialog[open]'); return (${expression}); })()`);
  const waitFor = async (expression) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (await evaluate(`Boolean(${expression})`)) return;
      await delay(80);
    }
    assert.fail(`Timed out: ${expression}\n${await evaluate("document.querySelector('dialog[open]')?.textContent || document.querySelector('main')?.textContent")}`);
  };
  const lastPut = () => evaluate(`window.__calls.filter(entry => entry.args[0] === '${layout}').at(-1)?.args[1]`);

  await open('/ctsv/work', 'staff', 390);
  await evaluate(`
    data['/api/v1/student-affairs/campuses'] = { actorId: 1, campusCode: 'HCM', canSelectCampus: false,
      campuses: [{ code: 'HCM', name: 'TP. Hồ Chí Minh' }] };
    const samplePlan = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect x="1" y="1" width="398" height="198" fill="white" stroke="#607d9b"/><rect x="30" y="30" width="130" height="65" fill="#eef4fb" stroke="#607d9b"/><rect x="30" y="108" width="130" height="65" fill="#eef4fb" stroke="#607d9b"/><rect x="208" y="30" width="160" height="143" fill="#eef4fb" stroke="#607d9b"/><text x="52" y="70" fill="#172b46">A101</text></svg>';
    const previewURL = 'data:image/svg+xml,' + encodeURIComponent(samplePlan);
    data['${catalog}'] = { layouts: [{ building: 'Tòa A', floor: '1', imageUrl: previewURL }],
      venues: [{ id: 1, code: 'A101', name: 'Phòng A101', building: 'Tòa A', floor: '1', planX: 20, planY: 33, isBookable: true }],
      attendanceLocations: {} };
    const uploadURL = new URL('/__qa-campus-upload', location.href).href;
    const imageURL = 'https://campus-images.example.test/floor.png';
    let uploaded;
    const realFetch = window.fetch.bind(window);
    window.fetch = (url, opts) => {
      if (url === uploadURL) { uploaded = opts.body; return Promise.resolve(new Response(null, { status: 201 })); }
      if (url === imageURL) return Promise.resolve(new Response(uploaded));
      return realFetch(url, opts);
    };
    data['/api/media/upload-intents'] = ({ method, body }) => {
      if (method !== 'POST' || body.kind !== 'campus-plan') throw Error('Wrong upload intent');
      return { uploadUrl: uploadURL, publicUrl: imageURL };
    };
    data['${layout}'] = ({ method, body }) => {
      if (method !== 'PUT') throw new Error('Expected PUT');
      const catalog = data['${catalog}'];
      const row = { building: body.building, floor: body.floor, imageUrl: body.uploadedImageUrl || body.imageUrl };
      catalog.layouts = catalog.layouts.filter(item => item.building !== row.building || item.floor !== row.floor).concat(row);
      for (const room of body.rooms) catalog.venues.push({ ...room, id: catalog.venues.length + 1, building: row.building, floor: row.floor });
      return row;
    };
  `);
  const intercept = (event) => {
    const { method, params } = JSON.parse(event.data);
    if (method !== 'Fetch.requestPaused') return;
    void call('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'image/svg+xml' }],
      body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect x="20" y="20" width="360" height="160" fill="#eef4fb" stroke="#173250"/></svg>').toString('base64'),
    }).catch(() => {});
  };
  ws.addEventListener('message', intercept);
  await call('Fetch.enable', { patterns: [{ urlPattern: 'https://*.example.test/*', resourceType: 'Image' }] });
  await open(route, 'staff', 390, '', true);
  await click('Thêm sơ đồ tầng');
  assert.equal(await current("dialog.querySelectorAll('input[type=file]').length"), 1);
  await fill('building', ' tòa a ');
  await fill('floor', '1');
  assert.match(await current('dialog.textContent'), /Đã có sơ đồ Tòa A/);
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), true);
  assert.equal(await lastPut(), undefined);
  await click('Mở chỉnh sửa', 'dialog[open]');
  await fill('imageUrl', 'https://example.test/replacement.png');
  assert.match(await current('dialog.textContent'), /Các phòng vẫn còn trong danh mục/);
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), true);
  await evaluate(`document.querySelector('dialog[open] input[type=checkbox]').click()`);
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), false);
  await click('Thay ảnh tầng', 'dialog[open]');
  await waitFor(`!document.querySelector('dialog[open]')`);
  assert.deepEqual((await lastPut()).body, { building: 'Tòa A', floor: '1', imageUrl: 'https://example.test/replacement.png',
    uploadedImageUrl: null, replaceGeometry: true, rooms: [] });

  await click('Thêm sơ đồ tầng');
  await fill('building', 'Tòa B');
  await fill('floor', '2');
  await evaluate(`(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400; canvas.height = 200;
    const stage = canvas.getContext('2d');
    stage.fillStyle = 'white'; stage.fillRect(0, 0, 400, 200);
    stage.strokeStyle = '#173250'; stage.lineWidth = 4;
    stage.strokeRect(25, 25, 130, 65); stage.strokeRect(25, 106, 130, 65); stage.strokeRect(200, 25, 170, 146);
    return new Promise(resolve => canvas.toBlob(blob => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], 'floor.png', { type: 'image/png' }));
      const input = document.querySelector('dialog[open] input[type=file]');
      input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      resolve();
    }, 'image/png'));
  })()`);
  await waitFor(`document.querySelector('dialog[open] .booking-admin-crop-stage img')?.complete`);
  assert.equal(await current('dialog.scrollWidth <= dialog.clientWidth'), true);
  for (const width of [390, 1280]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await delay(100);
    const screenshot = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(directory, `campus-floor-editor-${width}.png`), Buffer.from(screenshot.data, 'base64'));
  }
  await click('Lưu ảnh tầng', 'dialog[open]');
  await waitFor(`document.querySelector('.booking-admin-maps select')?.selectedOptions[0]?.textContent.includes('Tòa B')`);
  const saved = (await lastPut()).body;
  assert.equal(saved.replaceGeometry, false);
  assert.ok(saved.uploadedImageUrl);
  assert.deepEqual(saved.rooms, []);

  await click('Gắn phòng hàng loạt');
  assert.equal(await current("dialog.querySelector('input[name=imageUrl]')"), null);
  await evaluate(`document.querySelector('dialog[open] summary').click(); (() => {
    const rooms = [{ code:'B201', name:'Phòng B201', type:'Phòng', planX:10, planY:25 }];
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(rooms)], 'rooms.json', { type: 'application/json' }));
    const input = document.querySelector('dialog[open] input[type=file]');
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(`!document.querySelector('dialog[open] button[type=submit]')?.disabled`);
  await click('Lưu vị trí phòng', 'dialog[open]');
  await waitFor(`document.querySelector('main button[aria-label="Chỉnh sửa Phòng B201"]')`);
  assert.deepEqual((await lastPut()).body, { building: 'Tòa B', floor: '2', imageUrl: saved.uploadedImageUrl,
    uploadedImageUrl: null, replaceGeometry: false, rooms: [{ code: 'B201', name: 'Phòng B201', type: 'Phòng',
      planX: 10, planY: 25, capacity: 0, isBookable: false }] });
  assert.equal(await evaluate(`window.__calls.filter(entry => entry.args[0] === '/api/media/upload-intents').length`), 1);
  await click('Gắn phòng hàng loạt');
  await evaluate(`document.querySelector('dialog[open] summary').click(); (() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['[{"code":"B202","name":"Phòng B202","type":"Phòng","planX":30,"planY":40}]'],
      'rooms.json', { type: 'application/json' }));
    const input = document.querySelector('dialog[open] input[type=file]');
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    const catalog = data['${catalog}'];
    data['${catalog}'] = { ...catalog, layouts: catalog.layouts.map(item => item.building === 'Tòa B'
      ? { ...item, imageUrl: 'https://example.test/concurrent.png' } : item) };
  })()`);
  await waitFor(`document.querySelector('dialog[open] button[type=submit]')?.disabled === false`);
  await click('Lưu vị trí phòng', 'dialog[open]');
  await waitFor(`document.querySelector('dialog[open] [role=alert]')?.textContent.includes('Sơ đồ đã thay đổi')`);
  assert.equal((await lastPut()).body.rooms[0].code, 'B201');
  await click('Đóng', 'dialog[open]');

  await evaluate(`(() => {
    const catalog = data['${catalog}'];
    data['${catalog}'] = { ...catalog,
      layouts: [{ building: 'Tòa Hồ Sen', floor: '1', imageUrl: 'https://campus-images.example.test/recognition.jpg' }],
      venues: [{ id: 10, code: '101', name: 'Phòng 101', building: 'Tòa khác', floor: '2' }],
    };
    const previousFetch = window.fetch;
    window.fetch = (url, opts) => url === 'https://campus-images.example.test/recognition.jpg'
      ? previousFetch('/src/assets/campus-maps/hcm/ho-sen-1.jpg', opts) : previousFetch(url, opts);
  })()`);
  await click('Tải lại');
  await waitFor(`document.querySelector('.booking-admin-maps select')?.selectedOptions[0]?.textContent.includes('Tòa Hồ Sen')`);
  await click('Gắn phòng hàng loạt');
  await click('Nhận diện vùng và mã phòng', 'dialog[open]');
  await waitFor(`document.querySelector('dialog[open] .booking-admin-candidate input')`);
  assert.equal(await current("[...dialog.querySelectorAll('.booking-admin-candidate input')].every(input => input.value === '')"), true);
  assert.match(await current("dialog.querySelector('.booking-admin-candidate').textContent"), /Mã 101 đang dùng tại Tòa khác · tầng 2/);
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), true);
  const setDetectedCode = (code) => evaluate(`(() => {
    const input = document.querySelector('dialog[open] .booking-admin-candidate input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(code)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await setDetectedCode('101');
  assert.equal(await current("dialog.querySelector('.booking-admin-candidate input').getAttribute('aria-invalid')"), 'true');
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), true);
  await setDetectedCode('TEST-01');
  assert.equal(await current("dialog.querySelector('button[type=submit]').disabled"), false);
  await click('Lưu vị trí phòng', 'dialog[open]');
  await waitFor(`!document.querySelector('dialog[open]')`);
  assert.deepEqual((await lastPut()).body.rooms.map((room) => room.code), ['TEST-01']);
  await call('Fetch.disable');
  ws.removeEventListener('message', intercept);
  console.log('PASS floor setup: duplicate redirect, replacement confirmation, image-only upload, separate room mapping, stale image guard');
  console.log('PASS floor recognition: unapplied suggestions are not submitted and occupied codes show their location');
}