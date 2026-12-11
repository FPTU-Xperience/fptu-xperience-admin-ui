import { useEffect, useRef, useState } from 'react';
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Button } from '../../components/ui/index.js';

setWorkerUrl(workerUrl);

function position(value) {
  const { latitude, longitude } = value ?? {};
  if (latitude == null || latitude === '' || longitude == null || longitude === '') return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180 ? [lng, lat] : null;
}

export default function CampusAttendanceMap({ initialCenter, point, onPick, disabled }) {
  const canvas = useRef(null);
  const instance = useRef(null);
  const selection = useRef({ onPick, disabled });
  selection.current = { onPick, disabled };
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  function pick(coordinates) {
    if (selection.current.disabled) return;
    const { lat, lng } = coordinates.wrap();
    selection.current.onPick({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) });
  }

  useEffect(() => {
    const center = position(initialCenter);
    let map;
    let ready = false;
    const timeout = window.setTimeout(fail, 12000);
    function dispose() {
      window.clearTimeout(timeout);
      instance.current?.marker.remove();
      instance.current = null;
      const active = map;
      map = null;
      active?.remove();
    }
    function fail() {
      dispose();
      setStatus('error');
    }
    try {
      map = new Map({
        container: canvas.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: center ?? [106, 16],
        zoom: center ? 17.5 : 5,
        cooperativeGestures: true,
        renderWorldCopies: false,
        dragRotate: false,
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.once('load', () => {
        window.clearTimeout(timeout);
        instance.current = { map, marker: new Marker({ color: '#c2410c' }) };
        ready = true;
        setStatus('ready');
      });
      map.on('error', (event) => {
        if (!ready && map && !event.sourceId) fail();
      });
      map.on('click', ({ lngLat }) => { if (ready) pick(lngLat); });
    } catch {
      fail();
    }
    return dispose;
  }, [initialCenter, attempt]);

  useEffect(() => {
    if (!instance.current) return;
    const { map, marker } = instance.current;
    const selected = position(point);
    if (selected) marker.setLngLat(selected).addTo(map);
    else marker.remove();
  }, [point, status]);

  return (
    <div className="booking-admin-attendance-map">
      {status === 'loading' && <p role="status">Đang tải bản đồ…</p>}
      {status === 'error' && (
        <div role="alert">
          <p>Không tải được bản đồ. Bạn có thể nhập vĩ độ và kinh độ bên dưới.</p>
          <Button type="button" onClick={() => { setStatus('loading'); setAttempt((value) => value + 1); }}>Thử lại</Button>
        </div>
      )}
      <div ref={canvas} className="booking-admin-attendance-map__canvas" aria-label="Bản đồ chọn tọa độ cơ sở"
        hidden={status === 'error'} />
      {status === 'ready' && <Button type="button" disabled={disabled} onClick={() => pick(instance.current.map.getCenter())}>
        Ghim tại tâm bản đồ
      </Button>}
    </div>
  );
}
