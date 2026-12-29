import { useEffect, useRef, useState } from 'react';
import { FileUp, Map as MapIcon, MapPin, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { AlertBanner, Badge, Button, Field, Modal } from '../../components/ui/index.js';
import { hcmCampusMaps, recognizeHcmPlan } from './hcm-campus-maps.js';
import { cropFloorPlan, remapRoomToCrop, wholeImage } from './floor-plan-crop.js';
import FloorPlanCrop from './FloorPlanCrop.jsx';
import { availableRoomSuggestions, indexRoomCodes, normalizeRoomCode, prepareRoomMapping, roomLocationConflict } from './floor-plan-room-mapping.js';

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const layoutKey = ({ building, floor }) => JSON.stringify([building, floor]);
const normalizedName = (value) => value?.trim().toLocaleLowerCase('vi') ?? '';
const sameFloor = (first, second) => normalizedName(first.building) === normalizedName(second.building)
  && normalizedName(first.floor) === normalizedName(second.floor);
const layoutLabel = ({ building, floor }) => !building ? 'Bản đồ campus'
  : floor ? `${building} · Tầng ${floor}` : `Ghim ${building}`;
const validText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const validPoint = (value) => Number.isInteger(value) && value >= 0 && value <= 100;
const hasMarker = ({ planX, planY }) => planX != null && planY != null;
const imageAllowed = (file) => imageTypes.includes(file.type) && file.size > 0 && file.size <= 5 * 1024 * 1024;
const imageError = 'Chọn ảnh JPEG, PNG hoặc WebP tối đa 5 MB.';
const isHttpsImage = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};

function parseRooms(contents) {
  const rooms = JSON.parse(contents);
  if (!Array.isArray(rooms) || !rooms.length || rooms.length > 200 || rooms.some((room) =>
    !room || !validText(room.code, 40) || !validText(room.name, 160) || !validText(room.type, 40)
    || !validPoint(room.planX) || !validPoint(room.planY)
    || room.planArea != null && (typeof room.planArea !== 'string' || room.planArea.length > 256)
    || room.capacity != null && (!Number.isInteger(room.capacity) || room.capacity < 0 || room.capacity > 2147483647)
    || room.isBookable != null && typeof room.isBookable !== 'boolean')) {
    throw new Error('Tệp phải có 1–200 phòng với mã, tên, loại và tọa độ nguyên từ 0 đến 100.');
  }
  if (new Set(rooms.map(({ code }) => normalizeRoomCode(code))).size !== rooms.length) {
    throw new Error('Mỗi mã phòng chỉ được xuất hiện một lần.');
  }
  return rooms.map(({ code, name, type, planX, planY, planArea, capacity = 0, isBookable = false }) =>
    ({ code, name, type, planX, planY, planArea, capacity: capacity ?? 0, isBookable: isBookable ?? false }));
}

async function uploadPlan(file, userId) {
  if (!imageAllowed(file)) throw new Error(imageError);
  const intent = await api.request('/api/media/upload-intents', { method: 'POST', body: {
    kind: 'campus-plan', ownerId: String(userId), contentType: file.type, sizeBytes: file.size,
  },
  });
  const result = await fetch(intent.uploadUrl, {
    method: 'PUT', headers: { 'Content-Type': file.type }, body: file,
  });
  if (!result.ok) throw new Error('Tải ảnh lên thất bại. Vui lòng thử lại.');
  return intent.publicUrl;
}

export function FloorPlan({ imageUrl, rooms, onPosition, onRoom, draft = null }) {
  const [failed, setFailed] = useState(false);
  const press = useRef(null);
  if (!imageUrl) return null;
  if (failed) return <p role="status">Không mở được ảnh sơ đồ.</p>;
  const movedFromPress = ({ clientX, clientY }) => press.current &&
    Math.hypot(clientX - press.current.x, clientY - press.current.y) > 6;
  return (
    <div className="booking-admin-plan" data-editable={Boolean(onPosition)}>
      <img src={imageUrl} alt="Sơ đồ vị trí phòng" referrerPolicy="no-referrer" onError={() => setFailed(true)}
        draggable={false}
        onPointerDown={onPosition && ((event) => {
          press.current = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
        })}
        onPointerMove={onPosition && ((event) => {
          if (event.isPrimary && movedFromPress(event)) press.current = null;
        })}
        onPointerLeave={() => { press.current = null; }}
        onPointerCancel={() => { press.current = null; }}
        onClick={onPosition && ((event) => {
          const isTap = press.current && !movedFromPress(event);
          press.current = null;
          if (!isTap) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (!bounds.width || !bounds.height) return;
          const percent = (offset, size) => Number(Math.max(0, Math.min(100, 100 * offset / size)).toFixed(2));
          onPosition({
            x: percent(event.clientX - bounds.left, bounds.width),
            y: percent(event.clientY - bounds.top, bounds.height),
          });
        })} />
      <svg className="booking-admin-plan-areas" viewBox="0 0 100 100" preserveAspectRatio="none"
        role={onRoom ? 'group' : undefined} aria-label={onRoom ? 'Phòng trên sơ đồ' : undefined} aria-hidden={!onRoom}>
        {rooms.filter((room) => room.planArea).map((room) => (
          <polygon key={room.candidateId ?? room.code} points={room.planArea} vectorEffect="non-scaling-stroke"
            role={onRoom ? 'button' : undefined} tabIndex={onRoom ? 0 : undefined}
            aria-label={onRoom ? `Chỉnh sửa ${room.name}` : undefined}
            onClick={onRoom && (() => onRoom(room))}
            onKeyDown={onRoom && ((event) => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onRoom(room); }
            })}><title>{room.name}</title></polygon>
        ))}
        {draft && <>
          <polyline points={draft.map(({ x, y }) => `${x},${y}`).join(' ')} vectorEffect="non-scaling-stroke" />
          {draft.map(({ x, y }) => <circle key={`${x},${y}`} cx={x} cy={y} r=".5" fill="#a53b14" />)}
        </>}
      </svg>
      {rooms.filter((room) => room.candidateId).map((room) => (
        <span key={room.candidateId} className="booking-admin-plan-candidate" aria-hidden="true"
          style={{ left: `${room.planX}%`, top: `${room.planY}%` }}>{room.candidateId}</span>
      ))}
      {rooms.filter((room) => !room.planArea && hasMarker(room)).map((room) => (
        onRoom ? <button type="button" key={room.code} className="booking-admin-plan-pin" title={room.name}
          aria-label={`Chỉnh sửa ${room.name}`} style={{ left: `${room.planX}%`, top: `${room.planY}%` }}
          onClick={() => onRoom(room)} /> : <span key={room.code} className="booking-admin-plan-pin"
          aria-hidden="true" style={{ left: `${room.planX}%`, top: `${room.planY}%` }} />
      ))}
    </div>
  );
}

export function FloorPlanDialog({ path, editor, layouts, venues, userId, describe, onClose, onSaved, onEditExisting }) {
  const { item, preset } = editor;
  const mapping = editor.kind === 'room-mapping';
  const existing = item || (preset && layouts.find((layout) => sameFloor(layout, preset)));
  const [building, setBuilding] = useState(existing?.building ?? preset?.building ?? '');
  const [floor, setFloor] = useState(existing?.floor ?? preset?.floor ?? '');
  const destination = { building: building.trim(), floor: floor.trim() };
  const duplicate = !item && !preset && destination.building && destination.floor
    && layouts.find((layout) => sameFloor(layout, destination));
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? '');
  const [linkPreview, setLinkPreview] = useState(item?.imageUrl ?? '');
  const [confirmed, setConfirmed] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [file, setFile] = useState(null);
  const [prepared, setPrepared] = useState(null);
  const [crop, setCrop] = useState(wholeImage);
  const [candidates, setCandidates] = useState([]);
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [reading, setReading] = useState(false);
  const [invalidRooms, setInvalidRooms] = useState(false);
  const [freshVenues, setFreshVenues] = useState(null);
  const lock = useRef(false);
  const replacesImage = Boolean(!mapping && existing && (preset || file || imageUrl.trim() !== existing.imageUrl));
  const roomIndex = indexRoomCodes(freshVenues ?? venues);
  const selection = prepareRoomMapping(candidates, rooms, destination, roomIndex);
  const hasConflicts = selection.candidateErrors.size > 0 || selection.importErrors.length > 0;
  const suggestions = availableRoomSuggestions(candidates, rooms, destination, roomIndex);
  useEffect(() => {
    const image = prepared || file;
    if (!image) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, prepared]);

  useEffect(() => {
    if (!preset) return undefined;
    let active = true;
    (async () => {
      try {
        const response = await fetch(preset.imageUrl);
        if (!response.ok) throw new Error('Không tải được ảnh mẫu.');
        const { blob } = await cropFloorPlan(await response.blob(), preset.crop);
        if (!active) return;
        setPrepared(blob);
        setRooms(preset.rooms.map((room) => remapRoomToCrop(room, preset.crop)));
      } catch (issue) {
        if (active) setError(issue.message);
      }
    })();
    return () => { active = false; };
  }, [preset]);

  const changeFile = (image) => {
    setError(image && !imageAllowed(image) ? imageError : '');
    setConfirmed(false);
    setCrop(wholeImage);
    setFile(image);
  };

  const analyzeImage = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setAnalyzing(true);
    setError('');
    try {
      let source = editor.image?.blob;
      if (!source) {
        const response = await fetch(item.imageUrl, { referrerPolicy: 'no-referrer' });
        if (!response.ok) throw new Error('Không tải được ảnh sơ đồ.');
        source = await response.blob();
      }
      const { canvas } = await cropFloorPlan(source, wholeImage);
      const template = await recognizeHcmPlan(editor.image?.original || source);
      const templateRooms = template?.rooms.map((room) => remapRoomToCrop(room, editor.image?.crop ?? wholeImage))
        .filter((room) => validPoint(room.planX) && validPoint(room.planY) && room.planArea?.split(/[ ,]/)
          .every((coordinate) => Number(coordinate) >= 0 && Number(coordinate) <= 100));
      const result = template
        ? { rooms: templateRooms.map((room, index) => ({ ...room, candidateId: index + 1 })), textAvailable: true }
        : await (await import('./floor-plan-analysis.js')).analyzeFloorPlan(canvas);
      setCandidates(result.rooms.map((room) => ({ ...room, suggestedCode: room.code, suggestedName: room.name, code: '', name: '' })));
      if (!result.rooms.length) setAnalysisStatus('Không tìm thấy vùng phòng khép kín. Bạn có thể nhập tệp JSON hoặc đóng hộp thoại để gắn phòng thủ công.');
      else if (!result.textAvailable) setAnalysisStatus('Đã tìm vùng phòng. Hãy nhập mã phòng vì phần nhận diện chữ chưa khả dụng.');
      else setAnalysisStatus('Mã nhận diện chỉ là gợi ý. Điền mã hoặc áp dụng gợi ý cho các vùng cần lưu.');
    } catch (issue) {
      setError('Không phân tích được ảnh đã lưu. Máy chủ ảnh có thể không cho phép đọc ảnh. Hãy nhập tệp JSON hoặc gắn phòng thủ công.');
    } finally {
      lock.current = false;
      setBusy(false);
      setAnalyzing(false);
    }
  };

  const readRooms = async (json) => {
    if (!json) return;
    setReading(true);
    setRooms([]);
    setInvalidRooms(false);
    setError('');
    try {
      if (json.size > 128 * 1024) throw new Error('Tệp danh sách phòng phải nhỏ hơn 128 KB.');
      setRooms(parseRooms(await json.text()));
    } catch (issue) {
      setInvalidRooms(true);
      setError(issue instanceof SyntaxError ? 'Tệp danh sách phòng phải là JSON hợp lệ.' : issue.message);
    } finally {
      setReading(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (lock.current || reading || invalidRooms || hasConflicts || duplicate || (replacesImage && !confirmed) || (preset && !prepared)) return;
    if (!destination.building || !destination.floor) { setError('Nhập tên tòa nhà và tầng.'); return; }
    const link = imageUrl.trim();
    if (file && !imageAllowed(file)) { setError(imageError); return; }
    if (!file && !preset && !isHttpsImage(link)) { setError('Nhập URL ảnh HTTPS hợp lệ hoặc chọn một tệp ảnh.'); return; }
    const openBooking = new FormData(event.currentTarget).has('bookable');
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const mappedRooms = mapping || preset ? selection.rooms : [];
      if (mapping && !mappedRooms.length) throw new Error('Nhập ít nhất một mã phòng hoặc chọn tệp danh sách phòng.');
      const blob = preset ? prepared : file ? (await cropFloorPlan(file, crop)).blob : null;
      const catalog = await api.request(`${path}/catalog`);
      if (!Array.isArray(catalog?.layouts)) throw new Error('Không kiểm tra được sơ đồ đã lưu. Hãy thử lại.');
      const latest = catalog.layouts.find((layout) => sameFloor(layout, destination));
      if (Boolean(latest) !== Boolean(existing) || (latest && (layoutKey(latest) !== layoutKey(existing) || latest.imageUrl !== existing.imageUrl))) {
        throw new Error('Sơ đồ đã thay đổi. Đóng hộp thoại và tải lại trước khi tiếp tục.');
      }
      if (mappedRooms.length) {
        if (!Array.isArray(catalog.venues)) throw new Error('Không kiểm tra được danh mục phòng. Hãy thử lại.');
        setFreshVenues(catalog.venues);
        const freshSelection = prepareRoomMapping(candidates, rooms, destination, indexRoomCodes(catalog.venues));
        if (freshSelection.candidateErrors.size || freshSelection.importErrors.length) {
          throw new Error('Danh mục phòng đã thay đổi. Kiểm tra các mã được đánh dấu trước khi lưu.');
        }
      }
      const uploadedImageUrl = blob ? await uploadPlan(blob, userId) : null;
      const saved = await api.request(`${path}/layout`, { method: 'PUT', body: {
        ...destination, imageUrl: uploadedImageUrl ? null : link, uploadedImageUrl,
        replaceGeometry: replacesImage,
        rooms: mappedRooms.map((room) => ({ ...room, isBookable: preset ? openBooking : room.isBookable })),
      } });
      onSaved(mapping ? `Đã gắn ${mappedRooms.length} vị trí phòng lên sơ đồ.` :
        `Đã lưu ảnh ${layoutLabel(destination)}${preset ? ` và gắn ${mappedRooms.length} vị trí phòng` : '. Chọn Gắn phòng hàng loạt hoặc chỉnh từng phòng trên tầng này'}.`, {
        layout: destination,
        image: blob ? { blob, url: saved?.imageUrl || uploadedImageUrl, original: file, crop } : undefined,
      });
    } catch (issue) {
      setError(describe(issue));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const applySuggestions = (chosen) => {
    setError('');
    setCandidates((current) => current.map((room) => chosen.has(room.candidateId)
      ? { ...room, code: chosen.get(room.candidateId) } : room));
  };
  const visibleImage = preview || preset?.imageUrl || linkPreview;
  return (
    <Modal wide title={mapping ? 'Gắn phòng hàng loạt' : preset ? 'Nhập sơ đồ HCM' : item ? 'Chỉnh sửa sơ đồ tầng' : 'Thêm sơ đồ tầng'}
      description={mapping ? `${layoutLabel(item)} · Chỉ cập nhật vị trí phòng, không thay ảnh.`
        : preset ? 'Dùng ảnh mẫu HCM và các vị trí phòng có sẵn.' : 'Lưu ảnh nền cho một tầng. Bạn sẽ gắn phòng sau khi lưu.'}
      onClose={(event) => { if (busy) event?.preventDefault(); else onClose(); }}>
      <form className="booking-admin-dialog booking-plan-dialog" onSubmit={save}>
        {!mapping && (
          <fieldset disabled={busy}>
            <legend>Vị trí sơ đồ</legend>
            <div className="booking-admin-fields-grid">
              <Field label="Tòa nhà" hint="Dùng đúng tên trong danh mục địa điểm."><input name="building" required maxLength={80}
                value={building} onChange={(event) => setBuilding(event.target.value)} readOnly={Boolean(item || preset)} /></Field>
              <Field label="Tầng" hint="Ví dụ: G, 1 hoặc 2."><input name="floor" required maxLength={40}
                value={floor} onChange={(event) => setFloor(event.target.value)} readOnly={Boolean(item || preset)} /></Field>
            </div>
          </fieldset>
        )}
        {duplicate && <AlertBanner variant="warning" title={`Đã có sơ đồ ${layoutLabel(duplicate)}`}
          action={<Button type="button" onClick={() => onEditExisting(duplicate)}>Mở chỉnh sửa</Button>}>
          Dùng Chỉnh sửa sơ đồ để thay ảnh tầng này.
        </AlertBanner>}
        {!mapping && !preset && (
          <fieldset disabled={busy}>
              <legend>Ảnh nền của tầng</legend>
              <Field label="Tệp ảnh sơ đồ" hint="JPEG, PNG hoặc WebP, tối đa 5 MB.">
                <input type="file" accept={imageTypes.join(',')} onChange={(event) => changeFile(event.target.files[0] || null)} />
              </Field>
              {!file && <Field label="Hoặc URL ảnh HTTPS">
                <input type="url" name="imageUrl" maxLength={2048} value={imageUrl} placeholder="https://…"
                  onChange={(event) => { setImageUrl(event.target.value); setConfirmed(false); setError(''); }}
                  onBlur={() => setLinkPreview(isHttpsImage(imageUrl.trim()) ? imageUrl.trim() : '')} />
              </Field>}
              {file && imageAllowed(file) && preview && <FloorPlanCrop imageUrl={preview} crop={crop} onChange={setCrop} />}
              {!file && visibleImage && <FloorPlan key={visibleImage} imageUrl={visibleImage} rooms={[]} />}
          </fieldset>
        )}
        {(mapping || preset) && (
          <fieldset disabled={busy || reading}>
          <legend>{mapping ? 'Vị trí phòng trên ảnh đã lưu' : 'Vị trí phòng trong ảnh mẫu'}</legend>
          {visibleImage && <FloorPlan key={visibleImage} imageUrl={visibleImage} rooms={mapping && candidates.length ? candidates : rooms} />}
          {mapping && <div className="booking-admin-row">
            <Button type="button" icon={MapPin} busy={analyzing} disabled={busy} onClick={analyzeImage}>Nhận diện vùng và mã phòng</Button>
            <small>Chỉ lưu vùng đã điền mã hoặc đã áp dụng gợi ý.</small>
          </div>}
          {analyzing && <p role="status">Đang tìm vùng phòng và đọc mã trên ảnh…</p>}
          {analysisStatus && <p role="status">{analysisStatus}</p>}
          {candidates.length > 0 && (
            <>
              <div className="booking-admin-toolbar">
                <small role="status">{candidates.filter((room) => room.code.trim()).length}/{candidates.length} vùng đã điền mã</small>
                {suggestions.size > 0 && <Button type="button" onClick={() => applySuggestions(suggestions)}>
                  Áp dụng {suggestions.size} gợi ý hợp lệ
                </Button>}
              </div>
              <div className="booking-admin-candidates">
                {candidates.map((room) => {
                  const suggestedCode = normalizeRoomCode(room.suggestedCode);
                  const suggestedConflict = !room.code.trim() && suggestedCode
                    ? roomLocationConflict({ ...room, code: suggestedCode }, destination, roomIndex) : '';
                  return (
                    <div key={room.candidateId} className="booking-admin-candidate">
                      <Field label={`Mã phòng vùng ${room.candidateId}`} error={selection.candidateErrors.get(room.candidateId)}
                        hint={suggestedConflict || (suggestedCode ? `Gợi ý: ${suggestedCode}` : undefined)}>
                        <input maxLength={40} value={room.code} onChange={(event) => {
                          const code = event.target.value;
                          setError('');
                          setCandidates((current) => current.map((candidate) =>
                            candidate.candidateId === room.candidateId ? { ...candidate, code } : candidate));
                        }} />
                      </Field>
                      {suggestions.has(room.candidateId) && <Button type="button"
                        onClick={() => applySuggestions(new Map([[room.candidateId, suggestedCode]]))}>Dùng {suggestedCode}</Button>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {mapping && <details className="booking-plan-json">
            <summary>Nhập từ tệp JSON</summary>
            <Field label="Tệp danh sách phòng" hint='Tọa độ tính theo ảnh đã lưu (0–100%). Ví dụ: [{"code":"A101","name":"Phòng A101","type":"Phòng","planX":10,"planY":68}]. Tệp được ưu tiên khi trùng mã với vùng nhận diện.'>
              <input type="file" accept=".json,application/json" onChange={(event) => {
                const json = event.target.files[0];
                if (json) readRooms(json);
                else { setRooms([]); setInvalidRooms(false); setError(''); }
              }} />
            </Field>
          </details>}
          {rooms.length > 0 && <p>{rooms.length} phòng {preset ? 'trong sơ đồ mẫu' : 'trong tệp JSON'}.</p>}
          {selection.importErrors.length > 0 && <AlertBanner title={preset ? 'Sơ đồ mẫu có mã bị trùng' : 'Tệp JSON có mã bị trùng'}>
            <ul>{selection.importErrors.map((message) => <li key={message}>{message}</li>)}</ul>
            <p>{preset ? 'Có thể lưu ảnh riêng và gắn phòng sau.' : 'Sửa hoặc bỏ các mã này trong tệp, rồi chọn lại tệp.'}</p>
          </AlertBanner>}
          {mapping && <small>Mã mới tạo phòng trong danh mục. Phòng mới mặc định chưa nhận yêu cầu (trừ khi tệp JSON đặt isBookable là true). Phòng có sẵn giữ nguyên cấu hình đặt chỗ.</small>}
          {preset && <label className="booking-admin-checkbox"><input type="checkbox" name="bookable" />
            Mở nhận booking cho các phòng mới trong sơ đồ này
          </label>}
          </fieldset>
        )}
        {replacesImage && <AlertBanner variant="warning" title={`Thay ảnh ${layoutLabel(existing)}`}>
          <p>Ghim và vùng của phòng không được gắn trên ảnh mới sẽ bị gỡ khỏi tầng này. Các phòng vẫn còn trong danh mục.</p>
          <label className="booking-admin-checkbox"><input type="checkbox" checked={confirmed} disabled={busy}
            onChange={(event) => setConfirmed(event.target.checked)} /> Tôi xác nhận thay ảnh tầng</label>
        </AlertBanner>}
        {error && <AlertBanner>{error}</AlertBanner>}
        <div className="booking-admin-actions">
          <Button type="button" onClick={onClose} disabled={busy}>Đóng</Button>
          <Button type="submit" variant="primary" busy={busy && !analyzing}
            disabled={Boolean(analyzing || duplicate || reading || invalidRooms || hasConflicts || (replacesImage && !confirmed) || (preset && !prepared)
              || (mapping && !selection.rooms.length) || (!mapping && !preset && !file && !imageUrl.trim()))}>
            {mapping ? 'Lưu vị trí phòng' : preset ? 'Nhập ảnh và vị trí phòng' : replacesImage ? 'Thay ảnh tầng' : 'Lưu ảnh tầng'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AttendanceLocations({ venues, locations, setEditor }) {
  const buildings = [...new Map([...venues.map((room) => room.building || ''),
    ...Object.keys(locations)].map((building) => [building.toLocaleLowerCase('vi'), building])).values()];
  if (!buildings.includes('')) buildings.unshift('');

  return (
    <section>
      <header className="booking-admin-toolbar">
        <h3>Tọa độ điểm danh</h3>
        <Button icon={Plus} onClick={() => setEditor({
          kind: 'attendance-location', item: { building: '' }, create: true,
          center: locations[''] ?? Object.values(locations)[0],
        })}>Thêm cơ sở</Button>
      </header>
      <div className="booking-admin-room-list">
        {buildings.map((building) => {
          const point = locations[building] ?? locations[''];
          return (
            <Button key={building} onClick={() => setEditor({ kind: 'attendance-location', item: { building, ...point } })}>
              {building || 'Campus mặc định'} · {point ? `${point.latitude}, ${point.longitude}` : 'Chưa có tọa độ'}
            </Button>
          );
        })}
      </div>
    </section>
  );
}

export default function CampusBookingMaps({ campus, data, setEditor, showAttendanceLocations, choice, setChoice }) {
  const plans = (data.layouts || []).filter((item) => item.imageUrl || item.planX != null);
  const active = plans.find((item) => layoutKey(item) === choice) || plans[0];
  const activeKey = active ? layoutKey(active) : '';
  const rooms = data.venues.filter((room) => active?.floor && room.building === active.building
    && (room.floor === active.floor || room.planAreasByFloor?.[active.floor]));
  const mapRooms = rooms.map((room) => room.floor === active.floor ? room : { ...room, planArea: room.planAreasByFloor[active.floor] });
  const editRoom = (room) => setEditor({ kind: 'venues', layout: active, item: rooms.find((item) => item.code === room.code) });
  const unmappedRooms = active?.imageUrl ? rooms.filter((room) => !room.planArea && !hasMarker(room)) : rooms;
  return (
    <div className="booking-admin-maps">
      <section>
        <header className="booking-admin-toolbar">
          <h3><MapIcon size={20} /> Sơ đồ campus</h3>
          <div className="booking-admin-row">
            <Button variant="primary" icon={FileUp} onClick={() => setEditor({ kind: 'floor-plan' })}>Thêm sơ đồ tầng</Button>
            <Button onClick={() => setEditor({ kind: 'layout' })}>Cấu hình bản đồ campus</Button>
          </div>
        </header>
        <p className="booking-plan-hint">Lưu ảnh tầng trước, sau đó gắn các phòng cần hiển thị. Sơ đồ không tự mở nhận yêu cầu đặt phòng.</p>
        {active ? (
          <>
            <div className="booking-admin-row">
              <Field label="Sơ đồ đã lưu"><select value={activeKey} onChange={(event) => setChoice(event.target.value)}>
                {plans.map((item) => <option key={layoutKey(item)} value={layoutKey(item)}>{layoutLabel(item)}</option>)}
              </select></Field>
              <Button onClick={() => setEditor({ kind: active.floor ? 'floor-plan' : 'layout', item: active })}>Chỉnh sửa sơ đồ</Button>
            </div>
            <div className="booking-plan-workspace" data-floor={Boolean(active.floor)}>
              <div className="booking-plan-stage">
                {active.imageUrl ? <FloorPlan key={active.imageUrl} imageUrl={active.imageUrl} rooms={mapRooms} onRoom={editRoom} />
                  : <p className="booking-plan-hint">{active.floor ? 'Tầng này chưa có ảnh sơ đồ.' : 'Ghim tòa nhà dùng để chọn tòa trên bản đồ campus.'}</p>}
              </div>
              {active.floor && (
                <div className="booking-plan-rooms">
                  <div className="booking-admin-toolbar">
                    <h4>Phòng trên tầng</h4>
                    <Badge tone={rooms.length && !unmappedRooms.length ? 'green' : 'neutral'}>{rooms.length - unmappedRooms.length}/{rooms.length} đã gắn</Badge>
                  </div>
                  <p className="booking-plan-hint">{rooms.length === 0 ? 'Tầng này chưa có phòng trong danh mục.'
                    : 'Bấm ghim hoặc vùng trên ảnh để chỉnh phòng đã gắn.'}</p>
                  {active.imageUrl && <Button icon={MapPin} onClick={() => setEditor({ kind: 'room-mapping', item: active })}>Gắn phòng hàng loạt</Button>}
                  <Button icon={Plus} onClick={() => setEditor({ kind: 'venues', layout: active })}>Thêm phòng trên tầng</Button>
                  {unmappedRooms.length > 0 && (
                    <div className="booking-plan-unmapped">
                      <h5>Chưa hiện trên sơ đồ</h5>
                      {unmappedRooms.map((room) => <Button key={room.id} onClick={() => editRoom(room)}>{room.name}</Button>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : <p className="booking-admin-empty">Campus chưa có sơ đồ đã lưu.</p>}
      </section>
      {showAttendanceLocations && data.attendanceLocations && (
        <AttendanceLocations venues={data.venues} locations={data.attendanceLocations} setEditor={setEditor} />
      )}
      {campus === 'HCM' && (
        <section>
          <h3>Sơ đồ HCM có sẵn</h3>
          <div className="booking-admin-room-list">
            {hcmCampusMaps.map((preset) => (
              <Button key={layoutKey(preset)} onClick={() => setEditor({ kind: 'floor-plan', preset })}>
                Nhập {layoutLabel(preset)}
              </Button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
