import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useToggleFavorite } from './api'

/** Star toggle next to an exercise: starred exercises come first in lists and the picker. */
export function FavoriteButton({
  exerciseId,
  name,
  favorite,
  className,
}: {
  exerciseId: string
  name: string
  favorite: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { mutate } = useToggleFavorite()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-touch"
      aria-label={t('exercises.favoriteFor', { name })}
      aria-pressed={favorite}
      className={cn(favorite ? 'text-warning hover:text-warning' : 'text-muted-foreground', className)}
      onClick={(e) => {
        // Rows in the picker and lists are buttons/links themselves.
        e.preventDefault()
        e.stopPropagation()
        if (!isSupabaseConfigured) {
          toast(t('common.needsDatabase'))
          return
        }
        mutate({ exerciseId, favorite: !favorite }, { onError: () => toast.error(t('exercises.favoriteError')) })
      }}
    >
      <Star className={cn(favorite && 'fill-current')} />
    </Button>
  )
}
