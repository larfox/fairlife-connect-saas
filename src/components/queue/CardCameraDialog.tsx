import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  onAccept: (file: File) => void;
  onClose: () => void;
  onImport: () => void;
}

export default function CardCameraDialog({ onAccept, onClose, onImport }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeRef = useRef(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let camera: MediaStream | undefined;
    activeRef.current = true;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unavailable");
        camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (cancelled) camera.getTracks().forEach((track) => track.stop());
        else setStream(camera);
      } catch (cause) {
        if (cancelled) return;
        const name = (cause as DOMException)?.name;
        setError(name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser, or import a scan."
          : "The camera could not be opened. Check that a camera is connected and not in use, or import a scan.");
      }
    };
    void start();
    return () => {
      cancelled = true;
      activeRef.current = false;
      camera?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (videoRef.current && stream && !photo) videoRef.current.srcObject = stream;
  }, [stream, photo]);

  useEffect(() => {
    if (!photo) { setPhotoUrl(""); return; }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const takePicture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) return;
    setTaking(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Picture unavailable");
      context.drawImage(video, 0, 0);
      canvas.toBlob((blob) => {
        if (!activeRef.current) return;
        setTaking(false);
        if (blob) setPhoto(blob);
        else setError("The picture could not be taken. Try again or import a scan.");
      }, "image/jpeg", 0.9);
    } catch {
      setTaking(false);
      setError("The picture could not be taken. Try again or import a scan.");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[calc(100dvh-1rem)] overflow-y-auto p-4">
        <DialogHeader>
          <DialogTitle>Capture card with camera</DialogTitle>
          <DialogDescription>Position the whole card in view, take a picture, then accept it or retake it.</DialogDescription>
        </DialogHeader>
        {photo ? <img src={photoUrl} alt="Camera picture to review" className="max-h-[50dvh] w-full object-contain rounded border" /> : (
          <video ref={videoRef} aria-label="Live card camera" autoPlay playsInline muted
            onLoadedData={() => setReady(true)} className="max-h-[50dvh] w-full rounded border bg-muted object-contain" />
        )}
        {!stream && !error && <p role="status">Waiting for camera permission…</p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {photo ? <>
            <Button onClick={() => onAccept(new File([photo], `patient-card-${Date.now()}.jpg`, { type: "image/jpeg" }))}>Accept picture</Button>
            <Button variant="outline" onClick={() => { setReady(false); setPhoto(null); setError(""); }}>Retake picture</Button>
          </> : <Button disabled={!ready || taking} onClick={takePicture}>{taking ? "Taking picture…" : "Take picture"}</Button>}
          <Button variant="outline" onClick={onImport}>Import scan</Button>
          <Button variant="outline" onClick={onClose}>Cancel camera</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}