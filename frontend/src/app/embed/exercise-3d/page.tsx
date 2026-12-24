"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { exercise3dEntry } from "@/lib/exercise3d";

const Exercise3DViewer = dynamic(() => import("@/components/training/Exercise3DViewer"), { ssr: false });

function EmbedExercise3DInner() {
  const params = useSearchParams();
  const id = (params.get("id") ?? "").trim();
  const name = (params.get("name") ?? "").trim() || id;
  const entry = id ? exercise3dEntry(id) : null;

  if (!entry) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#f5f3f0] px-6 text-center text-sm text-muted">
        Bài tập này chưa có mô hình 3D.
      </div>
    );
  }

  return <Exercise3DViewer exerciseName={name} entry={entry} embedded onClose={() => {}} />;
}

export default function EmbedExercise3DPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-[#f5f3f0] text-sm text-muted">
          Đang tải mô hình 3D…
        </div>
      }
    >
      <EmbedExercise3DInner />
    </Suspense>
  );
}
