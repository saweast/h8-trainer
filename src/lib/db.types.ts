export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_blocks: {
        Row: {
          blocked_at: string
          blocked_by: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string
          blocked_by?: string | null
          reason: string
          user_id: string
        }
        Update: {
          blocked_at?: string
          blocked_by?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_blocks_blocked_by_fkey"
            columns: ["blocked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_blocks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      achievements: {
        Row: {
          category: string
          hidden: boolean
          id: string
          metric: string
          sort: number
          tiers: number[]
        }
        ComputedFields: never
        Insert: {
          category: string
          hidden?: boolean
          id: string
          metric: string
          sort: number
          tiers: number[]
        }
        Update: {
          category?: string
          hidden?: boolean
          id?: string
          metric?: string
          sort?: number
          tiers?: number[]
        }
        Relationships: []
      }
      admin_actions: {
        Row: {
          action: string
          admin_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          seq: number
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          seq?: never
          target_id?: string | null
        }
        Update: {
          action?: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          seq?: never
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_actions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_reads: {
        Row: {
          announcement_id: string
          dismissed_at: string | null
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          dismissed_at?: string | null
          seen_at?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          dismissed_at?: string | null
          seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          audience_trainer: string | null
          audience_users: string[]
          body: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          important: boolean
          lang: string | null
          link_label: string | null
          link_url: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          audience_trainer?: string | null
          audience_users?: string[]
          body?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          important?: boolean
          lang?: string | null
          link_label?: string | null
          link_url?: string | null
          starts_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          audience_trainer?: string | null
          audience_users?: string[]
          body?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          important?: boolean
          lang?: string | null
          link_label?: string | null
          link_url?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_audience_trainer_fkey"
            columns: ["audience_trainer"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          athlete_id: string
          id: string
          program_id: string | null
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          athlete_id: string
          id?: string
          program_id?: string | null
          template_id?: string | null
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          athlete_id?: string
          id?: string
          program_id?: string | null
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_achievements: {
        Row: {
          achievement_id: string
          athlete_id: string
          earned_at: string
          seen_at: string | null
          tier: number
          workout_id: string | null
        }
        ComputedFields: never
        Insert: {
          achievement_id: string
          athlete_id: string
          earned_at?: string
          seen_at?: string | null
          tier: number
          workout_id?: string | null
        }
        Update: {
          achievement_id?: string
          athlete_id?: string
          earned_at?: string
          seen_at?: string | null
          tier?: number
          workout_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "athlete_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_achievements_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_achievements_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workout_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_achievements_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      athlete_exercise_settings: {
        Row: {
          athlete_id: string
          drop_pct: number | null
          exercise_id: string
          rest_s: number | null
          setup_notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          drop_pct?: number | null
          exercise_id: string
          rest_s?: number | null
          setup_notes?: string | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          drop_pct?: number | null
          exercise_id?: string
          rest_s?: number | null
          setup_notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_exercise_settings_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athlete_exercise_settings_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      athletes: {
        Row: {
          created_at: string
          created_by: string | null
          display_name: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_name: string
          id?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_name?: string
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "athletes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athletes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      body_measurements: {
        Row: {
          arm_cm: number | null
          athlete_id: string
          body_fat_pct: number | null
          chest_cm: number | null
          created_at: string
          created_by: string | null
          hips_cm: number | null
          id: string
          measured_at: string
          notes: string | null
          thigh_cm: number | null
          waist_cm: number | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          arm_cm?: number | null
          athlete_id: string
          body_fat_pct?: number | null
          chest_cm?: number | null
          created_at?: string
          created_by?: string | null
          hips_cm?: number | null
          id?: string
          measured_at?: string
          notes?: string | null
          thigh_cm?: number | null
          waist_cm?: number | null
          weight_kg?: number | null
        }
        Update: {
          arm_cm?: number | null
          athlete_id?: string
          body_fat_pct?: number | null
          chest_cm?: number | null
          created_at?: string
          created_by?: string | null
          hips_cm?: number | null
          id?: string
          measured_at?: string
          notes?: string | null
          thigh_cm?: number | null
          waist_cm?: number | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "body_measurements_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "body_measurements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_link_requests: {
        Row: {
          athlete_id: string
          created_at: string
          email: string
          id: string
          trainer_id: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          email: string
          id?: string
          trainer_id: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          email?: string
          id?: string
          trainer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_link_requests_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: true
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_link_requests_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_notes: {
        Row: {
          athlete_id: string
          body: string
          created_at: string
          exercise_id: string | null
          id: string
          kind: string
          muscle_group: Database["public"]["Enums"]["muscle_group"] | null
          trainer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          body?: string
          created_at?: string
          exercise_id?: string | null
          id?: string
          kind?: string
          muscle_group?: Database["public"]["Enums"]["muscle_group"] | null
          trainer_id?: string
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          body?: string
          created_at?: string
          exercise_id?: string | null
          id?: string
          kind?: string
          muscle_group?: Database["public"]["Enums"]["muscle_group"] | null
          trainer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_notes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_notes_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_notes_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exercises: {
        Row: {
          archived_at: string | null
          created_at: string
          default_rest_s: number
          description: string | null
          equipment: Database["public"]["Enums"]["equipment_type"]
          id: string
          muscle_group: Database["public"]["Enums"]["muscle_group"]
          name: string
          owner_id: string | null
          slug: string | null
          video_url: string | null
          weight_step_kg: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          default_rest_s?: number
          description?: string | null
          equipment: Database["public"]["Enums"]["equipment_type"]
          id?: string
          muscle_group: Database["public"]["Enums"]["muscle_group"]
          name: string
          owner_id?: string | null
          slug?: string | null
          video_url?: string | null
          weight_step_kg?: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          default_rest_s?: number
          description?: string | null
          equipment?: Database["public"]["Enums"]["equipment_type"]
          id?: string
          muscle_group?: Database["public"]["Enums"]["muscle_group"]
          name?: string
          owner_id?: string | null
          slug?: string | null
          video_url?: string | null
          weight_step_kg?: number
        }
        Relationships: [
          {
            foreignKeyName: "exercises_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      favorite_exercises: {
        Row: {
          created_at: string
          exercise_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          exercise_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          exercise_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorite_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorite_exercises_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          athlete_id: string | null
          code: string
          created_at: string
          expires_at: string
          trainer_id: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          code?: string
          created_at?: string
          expires_at?: string
          trainer_id?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          athlete_id?: string | null
          code?: string
          created_at?: string
          expires_at?: string
          trainer_id?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invites_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          athlete_id: string
          created_at: string
          created_by: string | null
          ends_on: string | null
          id: string
          kind: Database["public"]["Enums"]["membership_kind"]
          notes: string | null
          paid_on: string | null
          sessions_total: number | null
          starts_on: string
          title: string | null
          trainer_id: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: string
          kind: Database["public"]["Enums"]["membership_kind"]
          notes?: string | null
          paid_on?: string | null
          sessions_total?: number | null
          starts_on?: string
          title?: string | null
          trainer_id?: string | null
        }
        Update: {
          athlete_id?: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["membership_kind"]
          notes?: string | null
          paid_on?: string | null
          sessions_total?: number | null
          starts_on?: string
          title?: string | null
          trainer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_cells: {
        Row: {
          plan_row_id: string
          sets: NonNullable<Json>
          week: number
        }
        ComputedFields: never
        Insert: {
          plan_row_id: string
          sets: NonNullable<Json>
          week: number
        }
        Update: {
          plan_row_id?: string
          sets?: NonNullable<Json>
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_cells_plan_row_id_fkey"
            columns: ["plan_row_id"]
            isOneToOne: false
            referencedRelation: "plan_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          plan_id: string
          plan_row_id: string | null
          week: number | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          plan_id: string
          plan_row_id?: string | null
          week?: number | null
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          plan_id?: string
          plan_row_id?: string | null
          week?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_comments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_comments_plan_row_id_fkey"
            columns: ["plan_row_id"]
            isOneToOne: false
            referencedRelation: "plan_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_days: {
        Row: {
          id: string
          name: string
          plan_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name?: string
          plan_id: string
          position: number
        }
        Update: {
          id?: string
          name?: string
          plan_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_days_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_rows: {
        Row: {
          exercise_id: string
          id: string
          notes: string | null
          plan_day_id: string
          position: number
          rest_s: number | null
          superset: number | null
        }
        ComputedFields: never
        Insert: {
          exercise_id: string
          id?: string
          notes?: string | null
          plan_day_id: string
          position: number
          rest_s?: number | null
          superset?: number | null
        }
        Update: {
          exercise_id?: string
          id?: string
          notes?: string | null
          plan_day_id?: string
          position?: number
          rest_s?: number | null
          superset?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_rows_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_rows_plan_day_id_fkey"
            columns: ["plan_day_id"]
            isOneToOne: false
            referencedRelation: "plan_days"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          archived_at: string | null
          athlete_id: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          owner_id: string
          source_plan_id: string | null
          updated_at: string
          weeks: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          athlete_id?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          owner_id?: string
          source_plan_id?: string | null
          updated_at?: string
          weeks?: number
        }
        Update: {
          archived_at?: string | null
          athlete_id?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string
          source_plan_id?: string | null
          updated_at?: string
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "plans_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plans_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plans_source_plan_id_fkey"
            columns: ["source_plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          birth_year: number | null
          can_be_trainer: boolean
          created_at: string
          display_name: string
          feedback_seen_at: string | null
          height_cm: number | null
          id: string
          is_admin: boolean
          is_trainer: boolean
          leaderboard_opt_in: boolean
          locale: string
          sex: string | null
          timezone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          birth_year?: number | null
          can_be_trainer?: boolean
          created_at?: string
          display_name?: string
          feedback_seen_at?: string | null
          height_cm?: number | null
          id: string
          is_admin?: boolean
          is_trainer?: boolean
          leaderboard_opt_in?: boolean
          locale?: string
          sex?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          birth_year?: number | null
          can_be_trainer?: boolean
          created_at?: string
          display_name?: string
          feedback_seen_at?: string | null
          height_cm?: number | null
          id?: string
          is_admin?: boolean
          is_trainer?: boolean
          leaderboard_opt_in?: boolean
          locale?: string
          sex?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      program_templates: {
        Row: {
          position: number
          program_id: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          position: number
          program_id: string
          template_id: string
        }
        Update: {
          position?: number
          program_id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_templates_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_templates_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          owner_id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sets: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          is_drop: boolean
          is_warmup: boolean
          position: number
          reps: number
          rpe: number | null
          weight_kg: number
          workout_exercise_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_drop?: boolean
          is_warmup?: boolean
          position: number
          reps?: number
          rpe?: number | null
          weight_kg?: number
          workout_exercise_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_drop?: boolean
          is_warmup?: boolean
          position?: number
          reps?: number
          rpe?: number | null
          weight_kg?: number
          workout_exercise_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sets_workout_exercise_id_fkey"
            columns: ["workout_exercise_id"]
            isOneToOne: false
            referencedRelation: "workout_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      streak_pauses: {
        Row: {
          athlete_id: string
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          reason: string
          starts_on: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          reason: string
          starts_on: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          reason?: string
          starts_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "streak_pauses_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streak_pauses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      template_exercises: {
        Row: {
          exercise_id: string
          id: string
          notes: string | null
          position: number
          rest_s: number | null
          sets: Json | null
          superset: number | null
          target_reps_max: number | null
          target_reps_min: number | null
          target_sets: number
          target_weight_kg: number | null
          template_id: string
        }
        ComputedFields: never
        Insert: {
          exercise_id: string
          id?: string
          notes?: string | null
          position: number
          rest_s?: number | null
          sets?: Json | null
          superset?: number | null
          target_reps_max?: number | null
          target_reps_min?: number | null
          target_sets?: number
          target_weight_kg?: number | null
          template_id: string
        }
        Update: {
          exercise_id?: string
          id?: string
          notes?: string | null
          position?: number
          rest_s?: number | null
          sets?: Json | null
          superset?: number | null
          target_reps_max?: number | null
          target_reps_min?: number | null
          target_sets?: number
          target_weight_kg?: number | null
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_exercises_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      templates: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          owner_id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "templates_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_athletes: {
        Row: {
          athlete_id: string
          created_at: string
          trainer_id: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          trainer_id: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          trainer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainer_athletes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainer_athletes_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainer_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decline_reason: string | null
          id: string
          message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainer_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainer_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity_days: {
        Row: {
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          user_id: string
        }
        Update: {
          day?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_activity_days_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          workout_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_comments_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workout_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_comments_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_exercises: {
        Row: {
          athlete_feedback: string | null
          difficulty: number | null
          exercise_id: string
          feedback_at: string | null
          feedback_by: string | null
          id: string
          notes: string | null
          plan_row_id: string | null
          position: number
          superset: number | null
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          athlete_feedback?: string | null
          difficulty?: number | null
          exercise_id: string
          feedback_at?: string | null
          feedback_by?: string | null
          id?: string
          notes?: string | null
          plan_row_id?: string | null
          position: number
          superset?: number | null
          workout_id: string
        }
        Update: {
          athlete_feedback?: string | null
          difficulty?: number | null
          exercise_id?: string
          feedback_at?: string | null
          feedback_by?: string | null
          id?: string
          notes?: string | null
          plan_row_id?: string | null
          position?: number
          superset?: number | null
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_feedback_by_fkey"
            columns: ["feedback_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_plan_row_id_fkey"
            columns: ["plan_row_id"]
            isOneToOne: false
            referencedRelation: "plan_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workout_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_exercises_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      workouts: {
        Row: {
          athlete_id: string
          created_at: string
          created_by: string | null
          finished_at: string | null
          group_id: string | null
          id: string
          last_activity_at: string
          membership_id: string | null
          notes: string | null
          paused_s: number
          plan_day_id: string | null
          plan_id: string | null
          plan_week: number | null
          program_id: string | null
          resumed_by: string | null
          started_at: string
          template_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          group_id?: string | null
          id?: string
          last_activity_at?: string
          membership_id?: string | null
          notes?: string | null
          paused_s?: number
          plan_day_id?: string | null
          plan_id?: string | null
          plan_week?: number | null
          program_id?: string | null
          resumed_by?: string | null
          started_at?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          group_id?: string | null
          id?: string
          last_activity_at?: string
          membership_id?: string | null
          notes?: string | null
          paused_s?: number
          plan_day_id?: string | null
          plan_id?: string | null
          plan_week?: number | null
          program_id?: string | null
          resumed_by?: string | null
          started_at?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workouts_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "membership_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_plan_day_id_fkey"
            columns: ["plan_day_id"]
            isOneToOne: false
            referencedRelation: "plan_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_resumed_by_fkey"
            columns: ["resumed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      membership_usage: {
        Row: {
          athlete_id: string | null
          created_at: string | null
          created_by: string | null
          ends_on: string | null
          id: string | null
          kind: Database["public"]["Enums"]["membership_kind"] | null
          notes: string | null
          paid_on: string | null
          sessions_total: number | null
          sessions_used: number | null
          starts_on: string | null
          title: string | null
          trainer_id: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          created_at?: string | null
          created_by?: string | null
          ends_on?: string | null
          id?: string | null
          kind?: Database["public"]["Enums"]["membership_kind"] | null
          notes?: string | null
          paid_on?: string | null
          sessions_total?: number | null
          sessions_used?: never
          starts_on?: string | null
          title?: string | null
          trainer_id?: string | null
        }
        Update: {
          athlete_id?: string | null
          created_at?: string | null
          created_by?: string | null
          ends_on?: string | null
          id?: string | null
          kind?: Database["public"]["Enums"]["membership_kind"] | null
          notes?: string | null
          paid_on?: string | null
          sessions_total?: number | null
          sessions_used?: never
          starts_on?: string | null
          title?: string | null
          trainer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_trainer_id_fkey"
            columns: ["trainer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      template_usage: {
        Row: {
          athlete_id: string | null
          last_used_at: string | null
          template_id: string | null
          times_used: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workouts_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_summaries: {
        Row: {
          athlete_id: string | null
          created_by: string | null
          exercise_count: number | null
          finished_at: string | null
          id: string | null
          membership_id: string | null
          paused_s: number | null
          set_count: number | null
          started_at: string | null
          template_id: string | null
          title: string | null
          volume_kg: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workouts_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "membership_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workouts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_link_request: { Args: { p_id: string }; Returns: string }
      add_drop_set: {
        Args: {
          p_after: string
          p_id: string
          p_reps?: number
          p_weight_kg: number
        }
        Returns: undefined
      }
      admin_actions_log: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          admin_name: string
          created_at: string
          details: Json
          id: string
          target_id: string
          target_name: string
        }[]
      }
      admin_activity_series: {
        Args: { p_days?: number; p_tz?: string }
        Returns: {
          day: string
          opened_d: number
          opened_m: number
          opened_w: number
          trained_d: number
          trained_m: number
          trained_w: number
          users_new: number
          users_total: number
          workouts_self: number
          workouts_with_trainer: number
        }[]
      }
      admin_announcement_audience: {
        Args: {
          p_audience: string
          p_lang?: string
          p_trainer?: string
          p_users?: string[]
        }
        Returns: number
      }
      admin_announcements: {
        Args: Record<PropertyKey, never>
        Returns: {
          audience: string
          audience_size: number
          audience_trainer: string
          audience_trainer_name: string
          audience_users: string[]
          body: string
          created_at: string
          created_by_name: string
          dismissed: number
          ends_at: string
          id: string
          important: boolean
          lang: string
          link_label: string
          link_url: string
          seen: number
          starts_at: string
          title: string
        }[]
      }
      admin_athlete_workouts: {
        Args: { p_athlete: string; p_limit?: number }
        Returns: {
          exercise_count: number
          finished_at: string
          id: string
          membership_id: string
          paused_s: number
          set_count: number
          started_at: string
          title: string
          volume_kg: number
        }[]
      }
      admin_badges: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_block_user: {
        Args: { p_reason: string; p_user: string }
        Returns: undefined
      }
      admin_content: {
        Args: {
          p_before?: string
          p_before_id?: string
          p_kind?: string
          p_limit?: number
          p_owner?: string
        }
        Returns: {
          created_at: string
          id: string
          info: Json
          kind: string
          name: string
          owner_avatar_url: string
          owner_id: string
          owner_name: string
        }[]
      }
      admin_custom_exercises: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived: boolean
          athletes: number
          created_at: string
          equipment: Database["public"]["Enums"]["equipment_type"]
          has_guide: boolean
          id: string
          muscle_group: Database["public"]["Enums"]["muscle_group"]
          name: string
          owner_avatar_url: string
          owner_id: string
          owner_name: string
          plan_rows: number
          templates: number
          workouts: number
        }[]
      }
      admin_data_quality: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decide_trainer_request: {
        Args: { p_approve: boolean; p_id: string; p_reason?: string }
        Returns: undefined
      }
      admin_delete_announcement: { Args: { p_id: string }; Returns: undefined }
      admin_delete_user: { Args: { p_user: string }; Returns: Json }
      admin_deletion_preview: { Args: { p_user: string }; Returns: Json }
      admin_exercise_stats: {
        Args: { p_days?: number; p_tz?: string }
        Returns: {
          athletes: number
          equipment: Database["public"]["Enums"]["equipment_type"]
          exercise_id: string
          is_custom: boolean
          muscle_group: Database["public"]["Enums"]["muscle_group"]
          name: string
          sets: number
          slug: string
          workouts: number
          workouts_all_time: number
        }[]
      }
      admin_live_workouts: {
        Args: Record<PropertyKey, never>
        Returns: {
          athlete_avatar_url: string
          athlete_id: string
          athlete_name: string
          done_sets: number
          exercise_count: number
          group_id: string
          id: string
          last_activity_at: string
          paused_s: number
          started_at: string
          title: string
          trainer_id: string
          trainer_name: string
        }[]
      }
      admin_overview: {
        Args: { p_days?: number; p_tz?: string }
        Returns: Json
      }
      admin_retention_cohorts: {
        Args: { p_tz?: string; p_weeks?: number }
        Returns: {
          active: number
          cohort: string
          cohort_size: number
          week_index: number
        }[]
      }
      admin_save_announcement: {
        Args: {
          p_audience: string
          p_audience_trainer?: string
          p_audience_users?: string[]
          p_body: string
          p_ends_at?: string
          p_id?: string
          p_important: boolean
          p_lang?: string
          p_link_label?: string
          p_link_url?: string
          p_starts_at?: string
          p_title: string
        }
        Returns: string
      }
      admin_set_can_be_trainer: {
        Args: { p_allowed: boolean; p_user: string }
        Returns: undefined
      }
      admin_trainer_clients: {
        Args: { p_trainer: string }
        Returns: {
          athlete_id: string
          avatar_url: string
          display_name: string
          has_account: boolean
          last_workout_at: string
          linked_at: string
          workouts_count: number
        }[]
      }
      admin_trainer_requests: {
        Args: { p_history?: boolean }
        Returns: {
          avatar_url: string
          can_be_trainer: boolean
          created_at: string
          decided_at: string
          decided_by_name: string
          decline_reason: string
          display_name: string
          id: string
          message: string
          registered_at: string
          status: string
          user_id: string
          workouts_count: number
        }[]
      }
      admin_trainers: {
        Args: { p_days?: number; p_tz?: string }
        Returns: {
          avatar_url: string
          clients: number
          clients_active: number
          clients_offline: number
          display_name: string
          group_sessions: number
          invites_created: number
          invites_used: number
          is_trainer: boolean
          packages_active: number
          packages_expiring: number
          sessions: number
          sessions_prev: number
          trainer_id: string
        }[]
      }
      admin_unblock_user: { Args: { p_user: string }; Returns: undefined }
      admin_user: { Args: { p_user: string }; Returns: Json }
      admin_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          block_reason: string
          blocked_at: string
          can_be_trainer: boolean
          clients_count: number
          created_at: string
          display_name: string
          id: string
          is_admin: boolean
          is_trainer: boolean
          last_opened_on: string
          last_workout_at: string
          sessions_count: number
          workouts_count: number
        }[]
      }
      admin_workout: { Args: { p_workout: string }; Returns: Json }
      admin_workouts_export: {
        Args: { p_days?: number; p_tz?: string }
        Returns: {
          athlete_has_account: boolean
          athlete_name: string
          day: string
          exercise_count: number
          finished_at: string
          id: string
          is_group: boolean
          paused_s: number
          set_count: number
          started_at: string
          title: string
          trainer_name: string
          volume_kg: number
        }[]
      }
      cancel_trainer_request: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_invite: { Args: { p_code: string }; Returns: string }
      close_stale_workouts: { Args: { p_athlete: string }; Returns: number }
      copy_plan: {
        Args: { p_athlete: string; p_name?: string; p_source: string }
        Returns: string
      }
      create_offline_client: {
        Args: { p_display_name: string }
        Returns: string
      }
      create_plan_from_templates: {
        Args: {
          p_athlete: string
          p_name: string
          p_template_ids: string[]
          p_weeks: number
        }
        Returns: string
      }
      decline_link_request: { Args: { p_id: string }; Returns: undefined }
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: Json }
      deletion_preview: { Args: Record<PropertyKey, never>; Returns: Json }
      dismiss_announcement: { Args: { p_id: string }; Returns: undefined }
      end_streak_pause: { Args: { p_id: string }; Returns: undefined }
      exercise_records: {
        Args: { p_athlete: string; p_exclude_workout?: string }
        Returns: {
          best_e1rm_kg: number
          best_reps: number
          best_set_volume_kg: number
          best_weight_kg: number
          exercise_id: string
          last_performed_at: string
          workouts_count: number
        }[]
      }
      finish_group_workout: {
        Args: { p_group: string; p_titles?: Json }
        Returns: {
          athlete_id: string
          completed_sets: number
          workout_id: string
        }[]
      }
      finish_workout: {
        Args: { p_title?: string; p_workout: string }
        Returns: {
          completed_sets: number
          finished_at: string
        }[]
      }
      get_achievements: {
        Args: { p_athlete: string }
        Returns: {
          category: string
          earned: Json
          hidden: boolean
          id: string
          tiers: number[]
          value: number
        }[]
      }
      get_invite: {
        Args: { p_code: string }
        Returns: {
          athlete_name: string
          status: string
          trainer_avatar_url: string
          trainer_name: string
        }[]
      }
      last_performance: {
        Args: {
          p_athlete: string
          p_exclude_workout?: string
          p_exercise: string
        }
        Returns: {
          is_drop: boolean
          is_warmup: boolean
          performed_at: string
          position: number
          reps: number
          weight_kg: number
          workout_id: string
        }[]
      }
      leaderboard: {
        Args: {
          p_age?: string
          p_exercise?: string
          p_height?: string
          p_limit?: number
          p_metric: string
          p_period?: string
          p_scope?: string
          p_sex?: string
          p_tz?: string
          p_weight_class?: string
        }
        Returns: {
          avatar_url: string
          display_name: string
          is_me: boolean
          place: number
          total: number
          value: number
        }[]
      }
      mark_achievements_seen: { Args: { p_athlete: string }; Returns: number }
      mark_announcements_seen: { Args: { p_ids: string[] }; Returns: undefined }
      merge_clients: {
        Args: { p_from: string; p_into: string }
        Returns: string
      }
      my_announcements: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          id: string
          important: boolean
          link_label: string
          link_url: string
          seen: boolean
          starts_at: string
          title: string
        }[]
      }
      my_link_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          athlete_name: string
          created_at: string
          id: string
          trainer_avatar_url: string
          trainer_name: string
          workouts_count: number
        }[]
      }
      next_plan_slot: {
        Args: { p_plan: string }
        Returns: {
          plan_day_id: string
          week: number
        }[]
      }
      next_program_template: {
        Args: { p_athlete: string; p_program: string }
        Returns: string
      }
      planned_exercises: {
        Args: { p_workout: string }
        Returns: {
          exercise_id: string
        }[]
      }
      request_client_link: {
        Args: { p_athlete: string; p_email: string }
        Returns: string
      }
      request_trainer: { Args: { p_message?: string }; Returns: string }
      restore_planned_exercises: {
        Args: { p_workout: string }
        Returns: {
          added: number
          workout_id: string
        }[]
      }
      resume_workout: {
        Args: { p_workout: string }
        Returns: {
          athlete_id: string
          workout_id: string
        }[]
      }
      save_plan: {
        Args: {
          p_athlete: string
          p_days: Json
          p_id: string
          p_name: string
          p_notes: string
          p_weeks: number
        }
        Returns: string
      }
      save_program: {
        Args: { p_id: string; p_name: string; p_template_ids: string[] }
        Returns: string
      }
      save_template: {
        Args: { p_id: string; p_items: Json; p_name: string; p_notes: string }
        Returns: string
      }
      start_group_workout: {
        Args: {
          p_athletes: string[]
          p_memberships?: string[]
          p_template?: string
        }
        Returns: string
      }
      start_streak_pause: {
        Args: {
          p_athlete: string
          p_ends_on: string
          p_reason: string
          p_starts_on: string
        }
        Returns: string
      }
      start_workout_from_plan: {
        Args: {
          p_day: string
          p_membership?: string
          p_plan: string
          p_week: number
        }
        Returns: string
      }
      start_workout_from_template: {
        Args: {
          p_athlete: string
          p_membership?: string
          p_program?: string
          p_template: string
        }
        Returns: string
      }
      streak_status: { Args: { p_athlete: string }; Returns: Json }
      touch_activity: { Args: { p_tz?: string }; Returns: undefined }
      trainer_clients_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          athlete_id: string
          avatar_url: string
          display_name: string
          has_account: boolean
          last_workout_at: string
          last_workout_id: string
          last_workout_title: string
          linked_at: string
        }[]
      }
      trainer_feedback_feed: {
        Args: { p_limit?: number }
        Returns: {
          athlete_id: string
          athlete_name: string
          author_name: string
          body: string
          created_at: string
          difficulty: number
          exercise_id: string
          kind: string
          plan_id: string
          plan_row_id: string
          week: number
          workout_id: string
        }[]
      }
    }
    Enums: {
      equipment_type:
        | "machine"
        | "barbell"
        | "dumbbell"
        | "cable"
        | "bodyweight"
        | "other"
      membership_kind: "trainer" | "gym"
      muscle_group:
        | "chest"
        | "back"
        | "shoulders"
        | "biceps"
        | "triceps"
        | "legs"
        | "glutes"
        | "calves"
        | "core"
        | "full_body"
        | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      equipment_type: [
        "machine",
        "barbell",
        "dumbbell",
        "cable",
        "bodyweight",
        "other",
      ],
      membership_kind: ["trainer", "gym"],
      muscle_group: [
        "chest",
        "back",
        "shoulders",
        "biceps",
        "triceps",
        "legs",
        "glutes",
        "calves",
        "core",
        "full_body",
        "other",
      ],
    },
  },
} as const
