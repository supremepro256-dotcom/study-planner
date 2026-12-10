import { useState } from 'react'

interface UserAvatarProps {
  name: string
  avatarUrl?: string | null
  sizeClass?: string
  textClass?: string
  fallbackClass?: string
}

export function UserAvatar({
  name,
  avatarUrl,
  sizeClass = 'h-9 w-9',
  textClass = 'text-sm',
  fallbackClass = 'bg-[#2e483b]/15 text-[#2e483b] dark:bg-[#4d9a76]/25 dark:text-[#86d1ab]',
}: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string>('')
  const initial = (name || 'U').trim().charAt(0).toUpperCase()
  const showImage = Boolean(avatarUrl && avatarUrl !== failedUrl)

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold ${sizeClass} ${textClass} ${
        showImage ? 'bg-black/5 dark:bg-white/10' : fallbackClass
      }`}
    >
      {showImage ? (
        <img
          src={avatarUrl!}
          alt={name}
          onError={() => setFailedUrl(avatarUrl ?? '')}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  )
}
