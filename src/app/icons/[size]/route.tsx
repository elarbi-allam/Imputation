import { ImageResponse } from "next/og";

export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }, { size: "maskable" }, { size: "180" }];
}

export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const { size } = await ctx.params;
  const maskable = size === "maskable";
  const px = maskable ? 512 : Number(size) || 512;
  const inner = maskable ? 0.62 : 0.78;
  return new ImageResponse(<Icon px={px} inner={inner} rounded={!maskable && size !== "180"} />, {
    width: px,
    height: px,
  });
}

function Icon({ px, inner, rounded }: { px: number; inner: number; rounded: boolean }) {
  const s = px * inner;
  return (
    <div
      style={{
        width: px,
        height: px,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #6366f1 0%, #4338ca 100%)",
        borderRadius: rounded ? px * 0.22 : 0,
      }}
    >
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <line x1="10" x2="14" y1="2" y2="2" />
        <line x1="12" x2="15" y1="14" y2="11" />
        <circle cx="12" cy="14" r="8" />
      </svg>
    </div>
  );
}
