/** Formas orgánicas suaves (raíces y hojas abstractas). Decoración única del sitio. */
export default function Formas({ variante = "portada" }: { variante?: "portada" | "espera" }) {
  if (variante === "espera") {
    return (
      <div className="formas" aria-hidden="true">
        <svg viewBox="0 0 200 200" width="260" style={{ right: -130, bottom: -150 }}>
          <path fill="#ffe7a8" d="M44 -58c14 11 25 27 27 44s-6 35-19 47-31 18-49 16-36-12-46-27-12-35-5-52 23-30 41-35 37-4 51 7z" transform="translate(100 100)" />
        </svg>
      </div>
    );
  }
  return (
    <div className="formas" aria-hidden="true">
      <svg viewBox="0 0 200 200" width="520" style={{ right: -160, top: -40 }}>
        <path fill="#ffd9bf" d="M48 -62c15 13 27 31 30 50s-3 40-16 54-33 21-53 21-40-7-53-21-19-35-16-54 16-37 31-50 34-20 45-19 17 6 32 19z" transform="translate(100 100)" />
      </svg>
      <svg viewBox="0 0 200 200" width="240" style={{ right: 180, top: 300 }}>
        <path fill="#ffe7a8" d="M38 -50c12 9 21 23 22 37s-6 30-17 41-27 17-42 16-30-9-39-21-12-29-8-43 15-25 28-32 27-8 38-1 6-6 18 3z" transform="translate(100 100)" />
      </svg>
      <svg viewBox="0 0 200 200" width="180" style={{ left: -70, top: 420 }}>
        <path fill="#d7e6d9" d="M36 -47c11 9 18 22 19 36s-6 28-16 38-25 15-39 14-28-8-36-19-11-27-7-40 13-24 25-30 25-7 36 0 7-8 18 1z" transform="translate(100 100)" />
      </svg>
    </div>
  );
}
