import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AboutMe, Sex } from '@/lib/aboutMe'
import { supabase } from '@/lib/supabase'

const aboutMeKey = (userId: string | undefined) => ['about-me', userId] as const

/** The signed-in person's sex, height and birth year. */
export function useAboutMe(userId: string | undefined) {
  return useQuery({
    queryKey: aboutMeKey(userId),
    enabled: Boolean(supabase && userId),
    staleTime: Infinity,
    queryFn: async (): Promise<AboutMe> => {
      const { data, error } = await supabase!.from('profiles').select('sex, height_cm, birth_year').eq('id', userId!).single()
      if (error) throw error
      return { sex: (data.sex as Sex | null) ?? null, heightCm: data.height_cm, birthYear: data.birth_year }
    },
  })
}

export function useSaveAboutMe(userId: string | undefined, athleteId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (next: AboutMe) => {
      const { error } = await supabase!
        .from('profiles')
        .update({ sex: next.sex, height_cm: next.heightCm, birth_year: next.birthYear })
        .eq('id', userId!)
      if (error) throw error
      return next
    },
    onSuccess: (next) => {
      queryClient.setQueryData(aboutMeKey(userId), next)
      // "profile_complete" may have just been earned
      void queryClient.invalidateQueries({ queryKey: ['achievements', athleteId] })
    },
  })
}
