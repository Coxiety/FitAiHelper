"use client";

/**
 * Khung 3D nhúng trong trình phát bài hướng dẫn từng bước (StepMobilityPlayer, GuidedRoutinesSection.tsx), thay hình
 * người que ở các bước có mục bật trong GUIDED_STEP_3D (lib/exercise3d.ts). Nạp bằng next/dynamic({ ssr: false }) nên
 * three không vào bundle ban đầu của trang Tập luyện.
 *
 * - MỘT renderer cho cả vòng đời trình phát; nhân vật (air_squat.fbx) tải một lần — lấy từ ArrayBuffer đã tải trước
 *   (lib/guided3dPreload.ts) nếu có, không thì tự tải.
 * - Clip dựng THEO YÊU CẦU: lúc mở chỉ dựng clip của bước đang chọn; clip còn lại của bước (đổi bên) và clip của bước kế
 *   tiếp (`nextPose`) dựng lúc trình duyệt rảnh. Bộ dựng cần nhân vật ở ma trận đơn vị → tạm đặt tỉ lệ 1 trong lúc dựng
 *   rồi trả 0,01 (cùng một tác vụ JS, không lọt khung vẽ nào); clip ra giống hệt dựng lúc tải.
 * - Đổi bước / qua giây `switchAtSec` (đổi bên) → chỉ đổi clip đang chạy (chuyển mờ ngắn), không tạo lại renderer.
 * - Chỉ ĐỌC `running` (dừng / chạy hoạt ảnh) và `elapsedSec` (số giây đã trôi của bước) từ trình phát; không đụng đồng hồ.
 * - Báo trạng thái qua `onStatus`: "loading" | "ready" | "error"; khi chưa "ready" hoặc lỗi, trình phát hiện người que.
 * - Tháo khung (rời trình phát / đổi bài) → dừng vòng vẽ, giải phóng geometry/material/texture, renderer và WebGL context.
 * Bản gốc modal xem 3D của bài tập (Exercise3DViewer.tsx) giữ nguyên, không dùng chung code để không ảnh hưởng 34 bài.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CHARACTER_MODEL_URL, guided3dEntry, type GuidedMoveId } from "@/lib/exercise3d";
import { characterBuffer, whenIdle } from "@/lib/guided3dPreload";
import { buildMove } from "@/lib/exercise3dMoves";

export type Guided3DStatus = "loading" | "ready" | "error";

interface GuidedStep3DProps {
  /** `pose` của bước đang chọn (khoá của GUIDED_STEP_3D). */
  pose: string;
  running: boolean;
  /** Số giây đã trôi của bước (durationSec − secondsLeft). */
  elapsedSec: number;
  /** `pose` của bước kế tiếp (dựng sẵn clip lúc rảnh). */
  nextPose?: string;
  onStatus: (status: Guided3DStatus) => void;
}

const CROSSFADE_SEC = 0.5;
/** Góc máy theo tư thế (đơn vị m sau khi thu nhỏ nhân vật 0,01). */
const FRAMING = {
  standing: { target: new THREE.Vector3(0, 1.15, 0), position: new THREE.Vector3(1.5, 1.5, 2.6) },
  floor: { target: new THREE.Vector3(0, 0.45, 0.15), position: new THREE.Vector3(2.4, 1.0, 1.1) },
} as const;

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}

/** Clip của bước tại thời điểm `elapsedSec` (đổi sang clip thứ hai từ giây switchAtSec). */
function clipIdFor(pose: string, elapsedSec: number): GuidedMoveId | null {
  const entry = guided3dEntry(pose);
  if (!entry) return null;
  const second = entry.clips[1];
  return second && entry.switchAtSec !== undefined && elapsedSec >= entry.switchAtSec ? second : entry.clips[0];
}

export default function GuidedStep3D({ pose, running, elapsedSec, nextPose, onStatus }: GuidedStep3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  // Đối tượng sống trong vòng đời renderer; effect đổi clip đọc qua ref
  const sceneRef = useRef<{
    mixer: THREE.AnimationMixer;
    clips: Map<GuidedMoveId, THREE.AnimationClip>;
    /** Clip của id (dựng nếu chưa có). */
    ensure: (id: GuidedMoveId) => THREE.AnimationClip;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
  } | null>(null);
  const [ready, setReady] = useState(false);
  const currentRef = useRef<{ id: GuidedMoveId; action: THREE.AnimationAction } | null>(null);
  const framingRef = useRef<keyof typeof FRAMING | null>(null);

  const wantedClip = clipIdFor(pose, elapsedSec);
  const framing = guided3dEntry(pose)?.framing ?? null;

  /** Chạy clip `id` (chuyển mờ từ clip đang chạy) và đặt góc máy khi đổi tư thế. */
  const applyClip = (id: GuidedMoveId | null, view: keyof typeof FRAMING | null) => {
    const s = sceneRef.current;
    if (!s || !id) return;
    if (currentRef.current?.id !== id) {
      const clip = s.ensure(id);
      const next = s.mixer.clipAction(clip);
      next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      const prev = currentRef.current?.action;
      // Đang chạy: chuyển mờ. Đang tạm dừng: đổi ngay (mixer đứng yên thì chuyển mờ không tiến triển).
      if (prev && runningRef.current) next.crossFadeFrom(prev, CROSSFADE_SEC, false);
      else prev?.stop();
      currentRef.current = { id, action: next };
    }
    if (view && framingRef.current !== view) {
      framingRef.current = view;
      s.camera.position.copy(FRAMING[view].position);
      s.controls.target.copy(FRAMING[view].target);
      s.controls.update();
    }
  };
  const applyRef = useRef(applyClip);
  applyRef.current = applyClip;
  const wantedRef = useRef({ id: wantedClip, view: framing });
  wantedRef.current = { id: wantedClip, view: framing };

  // Vòng đời renderer: tạo MỘT lần khi gắn, giải phóng hết khi tháo
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    onStatusRef.current("loading");

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      onStatusRef.current("error");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(Math.max(mount.clientWidth, 1), Math.max(mount.clientHeight, 1));
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf5f3f0);
    const camera = new THREE.PerspectiveCamera(38, Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1), 0.1, 100);
    camera.position.copy(FRAMING.standing.position);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(FRAMING.standing.target);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.2;
    controls.maxDistance = 6;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.update();

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8580, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xe4ded7, roughness: 1 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const clock = new THREE.Clock();
    let mixer: THREE.AnimationMixer | null = null;
    let character: THREE.Group | null = null;

    renderer.setAnimationLoop(() => {
      const delta = clock.getDelta();
      if (mixer && runningRef.current) mixer.update(delta);
      controls.update();
      renderer.render(scene, camera);
    });

    const resize = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    resize.observe(mount);

    (async () => {
      try {
        const loader = new FBXLoader();
        const buf = await characterBuffer();
        if (disposed) return;
        const loaded = buf
          ? loader.parse(buf, CHARACTER_MODEL_URL.slice(0, CHARACTER_MODEL_URL.lastIndexOf("/") + 1))
          : await loader.loadAsync(CHARACTER_MODEL_URL);
        if (disposed) {
          disposeObject(loaded);
          return;
        }
        character = loaded;
        const base = loaded.animations.find((c) => c.tracks.length > 0);
        if (!base) throw new Error("Thiếu clip gốc");
        // Dựng clip theo yêu cầu: tạm đặt tỉ lệ 1 (bộ dựng cần ma trận đơn vị), dựng, trả lại tỉ lệ, đặt lại tư thế clip
        const clips = new Map<GuidedMoveId, THREE.AnimationClip>();
        const ensure = (id: GuidedMoveId) => {
          const have = clips.get(id);
          if (have) return have;
          const scale = loaded.scale.x;
          loaded.scale.setScalar(1);
          loaded.updateMatrixWorld(true);
          const clip = buildMove(id, loaded, base, false).clip;
          loaded.scale.setScalar(scale);
          loaded.updateMatrixWorld(true);
          clips.set(id, clip);
          mixer?.update(0);
          return clip;
        };
        if (wantedRef.current.id) ensure(wantedRef.current.id); // clip bước đang chọn, trước khi thu nhỏ
        loaded.scale.setScalar(0.01); // Mixamo dùng cm → m
        scene.add(loaded);
        mixer = new THREE.AnimationMixer(loaded);
        sceneRef.current = { mixer, clips, ensure, camera, controls };
        applyRef.current(wantedRef.current.id, wantedRef.current.view);
        // một khung để nhân vật vào đúng tư thế đầu clip cả khi đang tạm dừng
        mixer.update(0);
        clock.getDelta();
        setReady(true);
        onStatusRef.current("ready");
      } catch {
        if (disposed) return;
        onStatusRef.current("error");
      }
    })();

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      resize.disconnect();
      if (mixer) {
        mixer.stopAllAction();
        if (character) mixer.uncacheRoot(character);
      }
      sceneRef.current = null;
      currentRef.current = null;
      framingRef.current = null;
      controls.dispose();
      disposeObject(scene); // nhân vật, sàn
      if (character && !character.parent) disposeObject(character);
      renderer.dispose();
      renderer.forceContextLoss(); // trả WebGL context ngay, không chờ trình duyệt thu gom
      renderer.domElement.remove();
    };
  }, []);

  // Đổi bước / đổi bên → đổi clip (renderer giữ nguyên)
  useEffect(() => {
    applyRef.current(wantedClip, framing);
    sceneRef.current?.mixer.update(0);
  }, [wantedClip, framing]);

  // Lúc rảnh: dựng sẵn clip còn lại của bước (đổi bên) rồi clip của bước kế tiếp — mỗi lần rảnh dựng một clip
  useEffect(() => {
    if (!ready) return;
    const queue = [...(guided3dEntry(pose)?.clips ?? []), ...(nextPose ? guided3dEntry(nextPose)?.clips ?? [] : [])];
    let cancel = () => {};
    const step = () => {
      const s = sceneRef.current;
      if (!s) return;
      const id = queue.find((q) => !s.clips.has(q));
      if (!id) return;
      cancel = whenIdle(() => {
        sceneRef.current?.ensure(id);
        step();
      });
    };
    step();
    return () => cancel();
  }, [ready, pose, nextPose]);

  // Đồng hồ về 0 (Đặt lại, Tập lại bước này, đổi bước) → chạy lại clip đang chọn từ giây 0, khớp với đồng hồ.
  // Đặt SAU effect đổi clip để bài hai bên (nghiêng cổ) đã chuyển về clip bên đầu trước khi chạy lại.
  const prevElapsedRef = useRef(elapsedSec);
  useEffect(() => {
    const prev = prevElapsedRef.current;
    prevElapsedRef.current = elapsedSec;
    if (elapsedSec !== 0 || prev === 0) return;
    const current = currentRef.current;
    const s = sceneRef.current;
    if (!current || !s) return;
    s.mixer.stopAllAction();
    current.action.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    s.mixer.update(0);
  }, [elapsedSec]);

  return (
    <div
      ref={mountRef}
      className="h-full w-full touch-none"
      role="img"
      aria-label="Mô phỏng 3D động tác của bước đang chọn; kéo để xoay góc nhìn"
    />
  );
}
