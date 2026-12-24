"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { guided3dEntry } from "@/lib/exercise3d";
import type { Guided3DStatus } from "@/components/training/GuidedStep3D";

const GuidedStep3D = dynamic(() => import("@/components/training/GuidedStep3D"), { ssr: false });

declare global {
  interface Window {
    __FITAI_UPDATE_GUIDED_3D__?: (next: {
      pose?: string;
      running?: boolean;
      elapsed?: number;
      nextPose?: string;
    }) => void;
    ReactNativeWebView?: { postMessage: (msg: string) => void };
  }
}

function EmbedGuided3DInner() {
  const params = useSearchParams();
  const [pose, setPose] = useState(() => (params.get("pose") ?? "").trim());
  const [running, setRunning] = useState(() => params.get("running") === "1");
  const [elapsed, setElapsed] = useState(() => Number(params.get("elapsed") ?? "0") || 0);
  const [nextPose, setNextPose] = useState<string | undefined>(() => {
    const v = (params.get("nextPose") ?? "").trim();
    return v || undefined;
  });

  useEffect(() => {
    window.__FITAI_UPDATE_GUIDED_3D__ = (patch) => {
      if (typeof patch.pose === "string") setPose(patch.pose.trim());
      if (typeof patch.running === "boolean") setRunning(patch.running);
      if (typeof patch.elapsed === "number" && Number.isFinite(patch.elapsed)) setElapsed(patch.elapsed);
      if (patch.nextPose !== undefined) setNextPose(patch.nextPose.trim() || undefined);
    };
    return () => {
      delete window.__FITAI_UPDATE_GUIDED_3D__;
    };
  }, []);

  const handleStatus = useCallback((status: Guided3DStatus) => {
    window.ReactNativeWebView?.postMessage(JSON.stringify({ type: "guided3d_status", status }));
  }, []);

  const entry = pose ? guided3dEntry(pose) : null;
  if (!entry) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#fafaf9] text-xs text-muted">
        Không có mô hình 3D cho bước này.
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#fafaf9]">
      <GuidedStep3D pose={pose} running={running} elapsedSec={elapsed} nextPose={nextPose} onStatus={handleStatus} />
    </div>
  );
}

export default function EmbedGuided3DPage() {
  return (
    <Suspense fallback={<div className="h-screen w-screen bg-[#fafaf9]" />}>
      <EmbedGuided3DInner />
    </Suspense>
  );
}
