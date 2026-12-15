import { isAndroidApp } from "./platform";
import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, ScanText } from "lucide-react";
import type { Worker } from "tesseract.js";

export function Scanner({ onRead }: { onRead: (s: string) => void }) {
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const worker = useRef<Worker>();
  const active = useRef(true);
  useEffect(
    () => () => {
      active.current = false;
      void worker.current?.terminate();
    },
    [],
  );
  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  function pick(f?: File) {
    if (!f) return;
    setMessage("");
    setPhoto(undefined);
    if (f.size > 20 * 1024 * 1024) {
      setMessage("Choose an image smaller than 20 MB.");
      return;
    }
    setPhoto(f);
  }
  async function read() {
    if (!photo || busy) return;
    setBusy(true);
    setMessage("Preparing the text reader…");
    try {
      const bitmap = await createImageBitmap(photo);
      const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const { createWorker, OEM, PSM } = await import("tesseract.js");
      if (!active.current) return;
      const dir = location.origin + "/ocr";
      const begin = performance.now();
      worker.current = await createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: dir + "/worker.min.js",
        corePath: dir,
        langPath: dir,
        gzip: !isAndroidApp,
        workerBlobURL: false,
        logger: (e) => {
          if (e.status === "recognizing text")
            setMessage("Reading on this device · " + Math.round(e.progress * 100) + "%");
        },
        errorHandler: () => setMessage("Reader unavailable. You can type or paste the text below."),
      });
      if (!active.current) return;
      await worker.current.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const { data } = await worker.current.recognize(canvas);
      if (!data.text.trim()) throw new Error("Empty");
      onRead(data.text.trim());
      setMessage(
        "Read locally in " +
          ((performance.now() - begin) / 1000).toFixed(1) +
          " s. Check the text and correct any mistakes.",
      );
    } catch {
      setMessage("Couldn’t read this image. Try a brighter, tighter crop or type the text below.");
    } finally {
      await worker.current?.terminate();
      worker.current = undefined;
      setBusy(false);
    }
  }
  return (
    <section className="scanner">
      <div className="row">
        <label className="btn outline">
          <Camera size={17} />
          Camera
          <input
            aria-label="Camera"
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            disabled={busy}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <label className="btn outline">
          <ImagePlus size={17} />
          Choose image
          <input
            aria-label="Choose image"
            type="file"
            accept="image/*"
            hidden
            disabled={busy}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {preview && (
        <>
          <img className="snap-photo" alt="Selected page" src={preview} />
          <div className="row">
            <button className="btn" disabled={busy} onClick={read}>
              <ScanText size={18} />
              Read text
            </button>
            <button
              className="bare"
              disabled={busy}
              onClick={() => {
                setPhoto(undefined);
                setMessage("");
              }}
            >
              Remove image
            </button>
          </div>
        </>
      )}
      <small className="muted">
        Photos stay on this device. The reader works best with printed English. Check handwriting and equations
        carefully. Only submitted text goes to the server.
      </small>
      {message && (
        <span role="status" className="small">
          {message}
        </span>
      )}
    </section>
  );
}
