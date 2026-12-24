"use client";

/**
 * Modal xem nhân vật 3D làm mẫu động tác (Mixamo, FBX). Chỉ chạy ở client: DailyWorkoutPlanner nạp file này bằng
 * next/dynamic({ ssr: false }) khi mở modal, nên gói three không vào bundle ban đầu của trang.
 *
 * - Nhân vật lấy từ air_squat.fbx; hoạt ảnh của bài (push_up.fbx, plank.fbx chỉ có hoạt ảnh) gắn vào cùng nhân vật
 *   qua AnimationMixer (cùng bộ xương Mixamo).
 * - Mục "procedural" (lib/exercise3d.ts): hoạt ảnh dựng bằng code trên cùng nhân vật (lib/exercise3dProcedural.ts),
 *   không tải thêm file. Mục có `note` hiện ghi chú trong khung.
 * - Lỗi tải (404, file hỏng, không có WebGL) → thông báo trong modal, không làm sập trang.
 * - Mục "fbx" có `props` đang bật: dụng cụ minh họa dựng bằng hình khối (lib/exercise3dProps.ts) — ghế, tạ ấm, dây
 *   kháng lực; dựng không được thì bỏ dụng cụ, vẫn chạy clip thường.
 * - Đóng modal → dừng vòng lặp vẽ và giải phóng geometry/material/texture/renderer (cả dụng cụ).
 */
import { useEffect, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CHARACTER_MODEL_URL, type Exercise3DEntry } from "@/lib/exercise3d";
import { buildProceduralClip } from "@/lib/exercise3dProcedural";
import { buildMove, isMoveId } from "@/lib/exercise3dMoves";
import { setupExerciseProp, type ExerciseProp } from "@/lib/exercise3dProps";

interface Exercise3DViewerProps {
  exerciseName: string;
  entry: Exercise3DEntry;
  onClose: () => void;
  /** True khi nhúng trong trang /embed cho WebView trên mobile (chiếm toàn màn hình, bỏ khung nền modal). */
  embedded?: boolean;
}

const LOAD_ERROR =
  "Không tải được mô hình 3D (thiếu file hoặc file bị hỏng). Bạn vẫn có thể bấm “Xem hướng dẫn” để xem video.";
const WEBGL_ERROR = "Trình duyệt của bạn không hiển thị được đồ hoạ 3D (WebGL). Hãy thử trình duyệt khác.";
const HIPS_POSITION_TRACK = "mixamorigHips.position";
const ROOT_MOTION_THRESHOLD = 1; // đơn vị của file Mixamo (cm): dời quá mức này giữa đầu và cuối clip = trôi

/** Clip đầu tiên có dữ liệu (air_squat.fbx có thêm một clip rỗng "Take 001"). */
function firstClip(animations: THREE.AnimationClip[]): THREE.AnimationClip | null {
  return animations.find((c) => c.tracks.length > 0) ?? null;
}

/** Hoạt ảnh làm hông trôi (root motion) → khóa x/z của hông ở giá trị khung đầu; giữ y (lên xuống khi squat/hít đất).
 *  Clip tại chỗ (đầu và cuối trùng vị trí) giữ nguyên để không mất chuyển động tự nhiên trong lúc tập. */
function lockRootMotionIfDrifting(clip: THREE.AnimationClip): void {
  const track = clip.tracks.find((t) => t.name === HIPS_POSITION_TRACK);
  if (!track || track.values.length < 6) return;
  const v = track.values;
  const last = v.length - 3;
  const drifts = Math.abs(v[last] - v[0]) > ROOT_MOTION_THRESHOLD || Math.abs(v[last + 2] - v[2]) > ROOT_MOTION_THRESHOLD;
  if (!drifts) return;
  const x0 = v[0];
  const z0 = v[2];
  for (let i = 0; i < v.length; i += 3) {
    v[i] = x0;
    v[i + 2] = z0;
  }
}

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

export default function Exercise3DViewer({ exerciseName, entry, onClose, embedded = false }: Exercise3DViewerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const playingRef = useRef(true);
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [propFailed, setPropFailed] = useState(false);

  // Esc để đóng; đưa focus vào nút đóng khi mở
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError(WEBGL_ERROR);
      setStatus("error");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf5f3f0);
    const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / Math.max(mount.clientHeight, 1), 0.1, 100);
    camera.position.set(2.4, 1.6, 3.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.7, 0);
    controls.enableDamping = true;
    controls.minDistance = 1.2;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI / 2 - 0.05; // không xoay xuống dưới sàn
    controls.update();

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8580, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 5, 4);
    scene.add(sun);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3, 48),
      new THREE.MeshStandardMaterial({ color: 0xe4ded7, roughness: 1 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const clock = new THREE.Clock();
    let mixer: THREE.AnimationMixer | null = null;
    let character: THREE.Group | null = null;
    let animSource: THREE.Group | null = null;
    let prop: ExerciseProp | null = null;

    renderer.setAnimationLoop(() => {
      const delta = clock.getDelta();
      if (mixer && playingRef.current) mixer.update(delta);
      prop?.update(); // dây bám đùi theo tư thế hiện tại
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
        const loadedCharacter = await loader.loadAsync(CHARACTER_MODEL_URL);
        if (disposed) {
          disposeObject(loadedCharacter);
          return;
        }
        character = loadedCharacter;
        let clip: THREE.AnimationClip | null;
        if (entry.kind === "procedural") {
          // Dựng trên nhân vật khi còn ở ma trận đơn vị (trước khi đổi tỉ lệ / thêm vào scene)
          const base = firstClip(loadedCharacter.animations);
          if (!base) throw new Error("FBX nhân vật không có hoạt ảnh gốc");
          if (isMoveId(entry.procedural)) {
            // Bài dựng theo đợt: clip + dụng cụ (nếu bật); lỗi dụng cụ → dựng lại không dụng cụ
            const withProps = entry.props?.enabled ?? false;
            try {
              const built = buildMove(entry.procedural, loadedCharacter, base, withProps);
              clip = built.clip;
              prop = built.prop;
            } catch (err) {
              if (!withProps) throw err;
              setPropFailed(true);
              clip = buildMove(entry.procedural, loadedCharacter, base, false).clip;
            }
          } else {
            clip = buildProceduralClip(entry.procedural, loadedCharacter, base);
          }
        } else if (entry.animationUrl === CHARACTER_MODEL_URL) {
          clip = firstClip(loadedCharacter.animations);
        } else {
          const loadedAnim = await loader.loadAsync(entry.animationUrl);
          if (disposed) {
            disposeObject(loadedAnim);
            return;
          }
          animSource = loadedAnim; // chỉ lấy clip; giữ lại để giải phóng khi đóng
          clip = firstClip(loadedAnim.animations);
        }
        if (!clip) throw new Error("FBX không có hoạt ảnh");

        if (entry.kind === "fbx" && entry.props?.enabled) {
          // Dụng cụ minh họa: dựng khi nhân vật còn ở ma trận đơn vị (cm); lỗi → bỏ dụng cụ, giữ clip thường
          try {
            prop = setupExerciseProp(entry.props.kind, loadedCharacter, clip);
            clip = prop.clip;
          } catch {
            prop = null;
            setPropFailed(true);
          }
        }
        if (entry.kind === "fbx") lockRootMotionIfDrifting(clip); // clip tự dựng đã đứng tại chỗ
        loadedCharacter.scale.setScalar(0.01); // Mixamo dùng cm → m
        scene.add(loadedCharacter);
        mixer = new THREE.AnimationMixer(loadedCharacter);
        mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
        clock.getDelta(); // bỏ khoảng thời gian tải, tránh giật khung đầu
        setStatus("ready");
      } catch {
        if (disposed) return;
        setError(LOAD_ERROR);
        setStatus("error");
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
      controls.dispose();
      prop?.dispose(); // ghế / tạ / dây
      disposeObject(scene); // nhân vật, sàn
      if (character && !character.parent) disposeObject(character); // đã tải nhưng chưa vào scene (lỗi giữa chừng)
      if (animSource) disposeObject(animSource);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [entry]);

  const note = entry.kind === "fbx" && entry.props?.enabled && !propFailed ? entry.props.note : entry.note;

  const togglePlaying = () => {
    playingRef.current = !playingRef.current;
    setPlaying(playingRef.current);
  };

  const container = (
    <div
      role={embedded ? undefined : "dialog"}
      aria-modal={embedded ? undefined : "true"}
      aria-labelledby="exercise-3d-title"
      className={
        embedded
          ? "flex h-screen w-screen flex-col overflow-hidden bg-white"
          : "flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      }
    >
      {!embedded && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id="exercise-3d-title" className="min-w-0 truncate text-sm font-semibold text-ink">
            Mô hình 3D: {exerciseName}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng mô hình 3D"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-gray-100 hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div
        className={
          embedded
            ? "relative min-h-0 flex-1 w-full bg-[#f5f3f0]"
            : "relative h-[60vh] max-h-[460px] min-h-[280px] w-full bg-[#f5f3f0]"
        }
      >
        <div ref={mountRef} className="absolute inset-0" />
        {status === "loading" && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-muted" role="status">
            Đang tải mô hình 3D…
          </p>
        )}
        {status === "error" && (
          <p className="absolute inset-0 flex items-center justify-center bg-[#f5f3f0] px-6 text-center text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
      </div>

      {note && <p className="border-t border-line bg-amber-50 px-4 py-2 text-xs text-amber-900">{note}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <button
          type="button"
          onClick={togglePlaying}
          disabled={status !== "ready"}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-gray-50 disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? "Tạm dừng" : "Phát"}
        </button>
        <p className="text-[11px] text-muted">
          {embedded ? "Chạm giữ kéo để xoay · chụm 2 ngón phóng to · " : "Kéo chuột để xoay, cuộn để phóng to · "}
          {entry.kind === "procedural"
            ? "Mô hình: Mixamo (Adobe), hoạt ảnh dựng bằng code"
            : "Mô hình & hoạt ảnh: Mixamo (Adobe)"}
        </p>
      </div>
    </div>
  );

  if (embedded) return container;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {container}
    </div>
  );
}
