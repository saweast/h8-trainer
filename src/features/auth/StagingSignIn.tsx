import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { safeStorage } from '@/lib/storage'
import { supabase } from '@/lib/supabase'
import { STAGING_PERSONAS } from './stagingPersonas'

const PASSWORD_KEY = 'h8.staging-password'

/**
 * Staging only: one tap signs in as a test person, so the trainer's and the client's side of a feature
 * can be checked without several Google accounts. The shared password (GitHub secret
 * STAGING_TEST_PASSWORD) is asked once per device; it guards nothing but made-up data.
 *
 * Plain Ukrainian on purpose: in the locale files these strings would ship to every client.
 */
export function StagingSignIn() {
  const [password, setPassword] = useState(() => safeStorage.get(PASSWORD_KEY) ?? '')
  const [known, setKnown] = useState(Boolean(password))
  const [pending, setPending] = useState(false)

  const savePassword = (e: FormEvent) => {
    e.preventDefault()
    if (!password.trim()) return
    setPassword(password.trim())
    setKnown(true)
  }

  const signIn = async (email: string) => {
    setPending(true)
    const { error } = await supabase!.auth.signInWithPassword({ email, password })
    if (!error) {
      safeStorage.set(PASSWORD_KEY, password) // the login screen goes away by itself
      return
    }
    setPending(false)
    if (error.code === 'invalid_credentials') {
      safeStorage.remove(PASSWORD_KEY)
      setPassword('')
      setKnown(false)
      toast.error('Пароль не підійшов, або тестові дані ще не створені')
    } else {
      toast.error(error.message)
    }
  }

  return (
    <section className="rounded-2xl border border-dashed border-warning/60 p-4" aria-labelledby="staging-people">
      <h2 id="staging-people" className="text-sm font-medium">
        Тестові люди
      </h2>
      {known ? (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {STAGING_PERSONAS.map((p) => (
            <li key={p.email}>
              <button
                type="button"
                disabled={pending}
                onClick={() => void signIn(p.email)}
                className="flex h-full min-h-14 w-full flex-col rounded-xl bg-secondary px-3 py-2 text-left disabled:opacity-50"
              >
                <span className="text-sm font-medium">{p.name}</span>
                <span className="text-xs text-muted-foreground">{p.about}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form onSubmit={savePassword} className="mt-3 flex gap-2">
          <Input
            type="password"
            autoComplete="off"
            className="h-11 rounded-xl"
            aria-label="Пароль тестових людей"
            placeholder="Пароль тестових людей"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" size="touch" variant="secondary">
            Далі
          </Button>
        </form>
      )}
    </section>
  )
}
