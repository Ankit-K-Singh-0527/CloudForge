
import { Link } from 'react-router'

interface BrandLogoProps {
  to?: string
  className?: string
  imageClassName?: string
  showTagline?: boolean
  taglineClassName?: string
}

export default function BrandLogo({
  to = '/',
  className = '',
  imageClassName = 'h-12 w-auto',
  showTagline = false,
  taglineClassName = 'text-xs tracking-[0.2em] text-white/60',
}: BrandLogoProps) {
  return (
    <Link
      to={to}
      aria-label="CloudForge home"
      className={`inline-flex items-center gap-3 ${className}`}
    >
      <img
        src="/images/cloudforge-logo.png"
        alt="CloudForge"
        className={`${imageClassName} object-contain`}
      />

      {showTagline && (
        <span className={taglineClassName}>
          AUTOMATED DEVOPS
        </span>
      )}
    </Link>
  )
}
