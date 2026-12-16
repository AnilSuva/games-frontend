import Link from "next/link";

export function Header() {
  return (
    <header className="sticky top-0 z-40 w-full bg-[#f7f6f2]/88 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 sm:h-14 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link
          href="/"
          className="flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] rounded-md py-1"
          aria-label="OmniPlay Home"
        >
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] transition-transform duration-200 group-hover:scale-110" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] transition-transform duration-200 group-hover:scale-110" />
          </div>

          <span className="text-base sm:text-lg font-semibold tracking-tight text-[#1c1917]">
            OmniPlay
          </span>
          <span className="hidden md:inline-block text-xs text-[#817a71] font-normal pl-2">
            Instant board, card &amp; arcade games
          </span>
        </Link>

        {/* Minimal Navigation */}
        <nav className="flex items-center gap-3 text-xs font-medium text-[#6b665f]">
          <Link
            href="/"
            className="hover:text-[#1c1917] transition-colors py-1"
          >
            Catalog
          </Link>
          <span className="text-[#d2cecd] select-none">/</span>
          <span className="text-[11px] font-mono text-[#817a71] bg-white/75 border border-[#e6e3dc] px-2 py-0.5 rounded-full">
            Zero Ads
          </span>
        </nav>
      </div>
    </header>
  );
}
