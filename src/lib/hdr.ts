/* HDR strobe: a WebGPU canvas in "extended" tone-mapping mode. Values above 1.0
   land in the display's HDR headroom (XDR / HDR monitors), so a flash can be
   brighter than page white. No shaders needed: each flash is just a clear. */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ctx = { dev: any; ctx: any };
export type Hdr = Ctx;

// No (dynamic-range: high) gate: some Chromium browsers (Dia) report false yet still show the
// headroom. On an SDR screen the extended values just clip to normal brightness, which is harmless.
export const hdrCapable = () => typeof window !== "undefined" && "gpu" in navigator;

export async function initHdr(canvas: HTMLCanvasElement): Promise<Ctx | null> {
  if (!hdrCapable()) return null;
  try {
    const gpu = (navigator as any).gpu;
    const adapter = await gpu.requestAdapter();
    if (!adapter) return null;
    const dev = await adapter.requestDevice();
    const ctx = canvas.getContext("webgpu") as any;
    if (!ctx) return null;
    canvas.width = 16; // a solid fill, so resolution doesn't matter
    canvas.height = 16;
    ctx.configure({ device: dev, format: "rgba16float", alphaMode: "premultiplied", colorSpace: "srgb", toneMapping: { mode: "extended" } });
    if (ctx.getConfiguration && ctx.getConfiguration().toneMapping?.mode !== "extended") return null; // browser ignored it: no headroom
    const c = { dev, ctx };
    paint(c, 0, 0, 0, 0);
    return c;
  } catch {
    return null;
  }
}

function paint({ dev, ctx }: Ctx, r: number, g: number, b: number, a: number) {
  const enc = dev.createCommandEncoder();
  const pass = enc.beginRenderPass({
    colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r, g, b, a } }],
  });
  pass.end();
  dev.queue.submit([enc.finish()]);
}

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Fill with `hex` at `boost`× SDR white (1 = normal, ~4-8 = punchy on XDR). */
export function hdrFlash(c: Ctx, hex: string, boost: number) {
  const n = parseInt(hex.slice(1), 16);
  // extended-sRGB values are gamma-encoded; scale in linear light, then re-encode
  const enc = (v: number) => {
    const L = lin(v / 255) * boost;
    return L <= 0.0031308 ? L * 12.92 : 1.055 * L ** (1 / 2.4) - 0.055;
  };
  paint(c, enc((n >> 16) & 255), enc((n >> 8) & 255), enc(n & 255), 1);
}

export const hdrOff = (c: Ctx) => paint(c, 0, 0, 0, 0);
