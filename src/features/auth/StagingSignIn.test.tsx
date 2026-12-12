import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { signInWithPassword, toastError } = vi.hoisted(() => ({ signInWithPassword: vi.fn(), toastError: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithPassword } } }))
vi.mock('sonner', () => ({ toast: { error: toastError } }))

import { StagingSignIn } from './StagingSignIn'

const KEY = 'h8.staging-password'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
})

describe('StagingSignIn', () => {
  it('asks for the password once, then signs in with one tap', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<StagingSignIn />)
    fireEvent.change(screen.getByLabelText('Пароль тестових людей'), { target: { value: ' test-password ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Далі' }))
    fireEvent.click(screen.getByRole('button', { name: /Олена Коваль/ }))
    await waitFor(() => expect(localStorage.getItem(KEY)).toBe('test-password'))
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'olena@demo.h8', password: 'test-password' })

    cleanup()
    render(<StagingSignIn />)
    expect(screen.queryByLabelText('Пароль тестових людей')).toBeNull()
    expect(screen.getByRole('button', { name: /Адмін h8/ })).toBeEnabled()
  })

  it('forgets a password that stopped working', async () => {
    localStorage.setItem(KEY, 'old-password')
    signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } })
    render(<StagingSignIn />)
    fireEvent.click(screen.getByRole('button', { name: /Олена Коваль/ }))
    expect(await screen.findByLabelText('Пароль тестових людей')).toHaveValue('')
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(toastError).toHaveBeenCalledOnce()
  })

  it('keeps the password when the problem is something else', async () => {
    localStorage.setItem(KEY, 'test-password')
    signInWithPassword.mockResolvedValue({ error: { code: 'email_provider_disabled', message: 'Email logins are disabled' } })
    render(<StagingSignIn />)
    fireEvent.click(screen.getByRole('button', { name: /Олена Коваль/ }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Email logins are disabled'))
    expect(localStorage.getItem(KEY)).toBe('test-password')
    expect(screen.getByRole('button', { name: /Олена Коваль/ })).toBeEnabled()
  })
})
