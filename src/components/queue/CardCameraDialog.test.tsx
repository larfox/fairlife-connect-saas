import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CardCameraDialog from "./CardCameraDialog";

describe("Card camera", () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  let stop: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    stop = vi.fn();
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:photo") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  });

  it("requests a rear-facing camera only after opening and stops it on leaving", async () => {
    const { unmount } = render(<CardCameraDialog onAccept={vi.fn()} onClose={vi.fn()} onImport={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: "environment" } }, audio: false }));
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("stops a camera that opens after the dialog was closed", async () => {
    let resolve: (stream: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { unmount } = render(<CardCameraDialog onAccept={vi.fn()} onClose={vi.fn()} onImport={vi.fn()} />);
    unmount();
    resolve!({ getTracks: () => [{ stop }] });
    await waitFor(() => expect(stop).toHaveBeenCalledOnce());
  });

  it("explains permission denial without automatically importing", async () => {
    getUserMedia.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    const onImport = vi.fn();
    render(<CardCameraDialog onAccept={vi.fn()} onClose={vi.fn()} onImport={onImport} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera permission was denied");
    expect(onImport).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Import scan" }));
    expect(onImport).toHaveBeenCalledOnce();
  });

  it("takes a picture, allows retaking, and accepts a JPEG without saving a record", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as any);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(new Blob(["photo"], { type: "image/jpeg" })));
    const onAccept = vi.fn();
    render(<CardCameraDialog onAccept={onAccept} onClose={vi.fn()} onImport={vi.fn()} />);
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    const video = screen.getByLabelText("Live card camera");
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 480 });
    fireEvent.loadedData(video);
    fireEvent.click(screen.getByRole("button", { name: "Take picture" }));
    expect(await screen.findByAltText("Camera picture to review")).toBeInTheDocument();
    expect(onAccept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retake picture" }));
    const retakeVideo = screen.getByLabelText("Live card camera");
    Object.defineProperty(retakeVideo, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(retakeVideo, "videoHeight", { configurable: true, value: 480 });
    fireEvent.loadedData(retakeVideo);
    fireEvent.click(screen.getByRole("button", { name: "Take picture" }));
    fireEvent.click(await screen.findByRole("button", { name: "Accept picture" }));
    expect(onAccept).toHaveBeenCalledWith(expect.objectContaining({ type: "image/jpeg" }));
  });
});