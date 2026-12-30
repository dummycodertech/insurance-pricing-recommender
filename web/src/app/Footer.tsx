import { Link } from "react-router-dom";

// >>> Global footer: data sources, licences, limitations, model version
export function Footer({ modelVersion }: { modelVersion: string }) {
  return (
    <footer className="border-t border-[var(--line)] mt-16 bg-[var(--bg)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-[var(--text-2)] leading-relaxed">
        <div className="flex flex-col gap-1.5">
          <div className="text-[var(--text)] font-medium">Data sources &amp; licences</div>
          <p>
            Motor claims: <span className="text-[var(--text)]">freMTPL2</span> (OpenML 41214 / 41215,
            France).
          </p>
          <p>
            Policy holdings: <span className="text-[var(--text)]">CoIL 2000</span> (UCI id 125,
            Netherlands), credited to UCI Machine Learning Repository and Sentient Machine Research.
            Non-commercial use only.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="text-[var(--text)] font-medium">Limitations</div>
          <p>
            Customer price elasticity in the two-insurer market is simulated, not observed. Single
            portfolio and period; no out-of-time split. Research benchmark, not a real tariff.
          </p>
        </div>

        <div className="flex flex-col gap-1.5 md:items-end md:text-right">
          <div className="text-[var(--text)] font-medium">Runtime &amp; source</div>
          <p className="font-mono-tabular">Model version {modelVersion}</p>
          <p>
            <Link to="/method" className="underline underline-offset-4 decoration-white/20 hover:text-[var(--text)]">
              Method &amp; verification
            </Link>
            {" · "}
            <span>No public remote configured</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
