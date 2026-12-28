"use client";

import React, { useEffect, useRef, useState } from "react";

interface CameraButtonProps {
  disabled?: boolean;
  onCapture: (imageBase64: string, mimeType: string, previewUrl: string) => void;
}

const MAX_DIM = 1024;
const JPEG_QUALITY = 0.75;

function compressSource(
  source: HTMLVideoElement | HTMLImageElement,
  naturalWidth: number,
  naturalHeight: number
) {
  const scale = Math.min(1, MAX_DIM / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  return {
    base64: dataUrl.split(",")[1],
    mimeType: "image/jpeg",
    previewUrl: dataUrl,
  };
}

export default function CameraButton({
  disabled = false,
  onCapture,
}: CameraButtonProps) {
  const [open, setOpen] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }

    let cancelled = false;
    setCamError(null);

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError(
          "Live camera isn't available here. Upload a photo instead."
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        setCamError(
          "Camera permission denied or no webcam detected. You can upload a photo below."
        );
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open]);

  const handleSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const { base64, mimeType, previewUrl } = compressSource(
      video,
      video.videoWidth,
      video.videoHeight
    );
    setOpen(false);
    onCapture(base64, mimeType, previewUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const { base64, mimeType, previewUrl } = compressSource(
          img,
          img.naturalWidth,
          img.naturalHeight
        );
        setOpen(false);
        onCapture(base64, mimeType, previewUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <button
        type="button"
        className="camera-btn"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title="Scan an item with EcoScan Camera"
        aria-label="Open camera scanner"
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
          <circle cx="12" cy="13" r="3" />
        </svg>
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleFileChange}
      />

      {open && (
        <div className="cam-modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="cam-modal glass"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cam-modal-header">
              <span>EcoScan Camera</span>
              <button
                type="button"
                className="cam-close-btn"
                onClick={() => setOpen(false)}
                aria-label="Close camera"
              >
                ×
              </button>
            </div>

            {camError ? (
              <p className="cam-error">{camError}</p>
            ) : (
              <div className="cam-preview-wrap">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="cam-video"
                />
              </div>
            )}

            <div className="cam-actions">
              <button
                type="button"
                className="cam-upload-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Photo
              </button>
              {!camError && (
                <button
                  type="button"
                  className="cam-capture-btn"
                  onClick={handleSnapshot}
                >
                  Scan Item
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}