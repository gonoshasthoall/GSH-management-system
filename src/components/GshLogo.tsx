interface GshLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function GshLogo({ size = 'md', className = '' }: GshLogoProps) {
  const dims =
    size === 'sm'
      ? 'h-9 w-9 p-0.5 rounded-lg'
      : size === 'lg'
      ? 'h-16 w-16 p-1 rounded-2xl'
      : 'h-11 w-11 p-0.5 rounded-xl';

  return (
    <div
      className={`shrink-0 overflow-hidden bg-white ring-1 ring-[#172B24]/8 shadow-xs flex items-center justify-center ${dims} ${className}`}
    >
      <img
        src="/assets/aistudio/6_f1e4e4fd.jpeg"
        alt="Gonoshastho Homeo (GSH) logo"
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain scale-[1.55]"
      />
    </div>
  );
}
