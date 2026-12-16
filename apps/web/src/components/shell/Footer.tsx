export function Footer() {
  return (
    <footer className="mt-auto bg-[#f7f6f2] py-6 sm:py-8 text-center text-xs text-[#9c978e]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <p className="font-normal text-[#6b665f]">
          OmniPlay — Thoughtful, tactile web games.
        </p>
        <div className="flex items-center gap-3 text-[11px] text-[#9c978e]">
          <span>Lightweight</span>
          <span className="text-[#d2cecd]">•</span>
          <span>Zero Ads</span>
          <span className="text-[#d2cecd]">•</span>
          <span>Instant Play</span>
        </div>
      </div>
    </footer>
  );
}
