// HAND-WRITTEN to mirror supabase/migrations (no local DB available). Regenerate with: npx supabase gen types typescript --project-id <id> --schema public > src/types/supabase.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email?: string | null
          full_name?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string | null
          full_name?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      accounts: {
        Row: {
          id: string
          name: string
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          created_by?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // Plan tiers: members read; only the service role writes. No row = starter.
      account_subscriptions: {
        Row: {
          account_id: string
          plan: 'starter' | 'pro' | 'portfolio'
          billing_interval: 'month' | 'year' | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          current_period_end: string | null
          cancel_at_period_end: boolean
          comped: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          account_id: string
          plan?: 'starter' | 'pro' | 'portfolio'
          billing_interval?: 'month' | 'year' | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean
          comped?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          plan?: 'starter' | 'pro' | 'portfolio'
          billing_interval?: 'month' | 'year' | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean
          comped?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'account_subscriptions_account_id_fkey'
            columns: ['account_id']
            isOneToOne: true
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      accounts_memberships: {
        Row: {
          id: string
          account_id: string
          user_id: string
          role: Database['public']['Enums']['account_role']
          created_at: string
          // 6B-1: kept in sync with `role` by a trigger (Owner role <-> 'owner'); null only before backfill.
          role_id: string | null
        }
        Insert: {
          id?: string
          account_id: string
          user_id: string
          role?: Database['public']['Enums']['account_role']
          created_at?: string
          role_id?: string | null
        }
        Update: {
          id?: string
          account_id?: string
          user_id?: string
          role?: Database['public']['Enums']['account_role']
          created_at?: string
          role_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'accounts_memberships_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'accounts_memberships_role_fkey'
            columns: ['role_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'account_roles'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      account_invites: {
        Row: {
          id: string
          account_id: string
          email: string
          role: Database['public']['Enums']['account_role']
          token: string
          status: Database['public']['Enums']['invite_status']
          invited_by: string
          accepted_by: string | null
          accepted_at: string | null
          created_at: string
          expires_at: string
        }
        Insert: {
          id?: string
          account_id: string
          email: string
          role?: Database['public']['Enums']['account_role']
          token?: string
          status?: Database['public']['Enums']['invite_status']
          invited_by: string
          accepted_by?: string | null
          accepted_at?: string | null
          created_at?: string
          expires_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          email?: string
          role?: Database['public']['Enums']['account_role']
          token?: string
          status?: Database['public']['Enums']['invite_status']
          invited_by?: string
          accepted_by?: string | null
          accepted_at?: string | null
          created_at?: string
          expires_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'account_invites_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      properties: {
        Row: {
          id: string
          account_id: string
          name: string
          address_line1: string
          address_line2: string | null
          city: string
          state: string
          postal_code: string
          country: string
          property_type: Database['public']['Enums']['property_type']
          status: Database['public']['Enums']['property_status']
          purchase_price: number | null
          current_value: number | null
          notes: string | null
          created_by: string
          created_at: string
          updated_at: string
          slug: string | null
          title: string | null
          description: string | null
          nightly_rate_cents: number | null
          cleaning_fee_cents: number
          max_guests: number | null
          check_in_time: string
          check_out_time: string
          tax_percent: number
          is_published: boolean
          // 6B-3: values of the account's custom fields for this record type (see CustomValues). Staff-only.
          custom_values: Json
        }
        Insert: {
          id?: string
          account_id: string
          name: string
          address_line1: string
          address_line2?: string | null
          city: string
          state: string
          postal_code: string
          country?: string
          property_type: Database['public']['Enums']['property_type']
          status?: Database['public']['Enums']['property_status']
          purchase_price?: number | null
          current_value?: number | null
          notes?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
          slug?: string | null
          title?: string | null
          description?: string | null
          nightly_rate_cents?: number | null
          cleaning_fee_cents?: number
          max_guests?: number | null
          check_in_time?: string
          check_out_time?: string
          tax_percent?: number
          is_published?: boolean
          custom_values?: Json
        }
        Update: {
          id?: string
          account_id?: string
          name?: string
          address_line1?: string
          address_line2?: string | null
          city?: string
          state?: string
          postal_code?: string
          country?: string
          property_type?: Database['public']['Enums']['property_type']
          status?: Database['public']['Enums']['property_status']
          purchase_price?: number | null
          current_value?: number | null
          notes?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
          slug?: string | null
          title?: string | null
          description?: string | null
          nightly_rate_cents?: number | null
          cleaning_fee_cents?: number
          max_guests?: number | null
          check_in_time?: string
          check_out_time?: string
          tax_percent?: number
          is_published?: boolean
          custom_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'properties_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      tenants: {
        Row: {
          id: string
          account_id: string
          full_name: string
          email: string | null
          phone: string | null
          notes: string | null
          created_by: string
          created_at: string
          updated_at: string
          custom_values: Json
        }
        Insert: {
          id?: string
          account_id: string
          full_name: string
          email?: string | null
          phone?: string | null
          notes?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Update: {
          id?: string
          account_id?: string
          full_name?: string
          email?: string | null
          phone?: string | null
          notes?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'tenants_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      leases: {
        Row: {
          id: string
          account_id: string
          property_id: string
          primary_tenant_id: string
          start_date: string
          end_date: string | null
          monthly_rent_cents: number
          due_day: number
          security_deposit_cents: number
          status: Database['public']['Enums']['lease_status']
          notes: string | null
          created_by: string
          created_at: string
          updated_at: string
          custom_values: Json
        }
        Insert: {
          id?: string
          account_id: string
          property_id: string
          primary_tenant_id: string
          start_date: string
          end_date?: string | null
          monthly_rent_cents: number
          due_day: number
          security_deposit_cents?: number
          status?: Database['public']['Enums']['lease_status']
          notes?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Update: {
          id?: string
          account_id?: string
          property_id?: string
          primary_tenant_id?: string
          start_date?: string
          end_date?: string | null
          monthly_rent_cents?: number
          due_day?: number
          security_deposit_cents?: number
          status?: Database['public']['Enums']['lease_status']
          notes?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'leases_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'leases_property_id_fkey'
            columns: ['property_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'properties'
            referencedColumns: ['id', 'account_id']
          },
          {
            foreignKeyName: 'leases_primary_tenant_id_fkey'
            columns: ['primary_tenant_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'tenants'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      rent_payments: {
        Row: {
          id: string
          account_id: string
          lease_id: string
          amount_cents: number
          paid_on: string
          period_month: string
          method: Database['public']['Enums']['payment_method']
          note: string | null
          created_by: string
          edited_at: string | null
          edited_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          account_id: string
          lease_id: string
          amount_cents: number
          paid_on: string
          period_month: string
          method: Database['public']['Enums']['payment_method']
          note?: string | null
          created_by: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          lease_id?: string
          amount_cents?: number
          paid_on?: string
          period_month?: string
          method?: Database['public']['Enums']['payment_method']
          note?: string | null
          created_by?: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'rent_payments_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'rent_payments_lease_id_fkey'
            columns: ['lease_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'leases'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      rent_payment_audit: {
        Row: {
          id: string
          account_id: string
          payment_id: string
          lease_id: string
          action: string
          old_row: Json
          changed_by: string | null
          changed_at: string
        }
        Insert: {
          id?: string
          account_id: string
          payment_id: string
          lease_id: string
          action: string
          old_row: Json
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          payment_id?: string
          lease_id?: string
          action?: string
          old_row?: Json
          changed_by?: string | null
          changed_at?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          id: string
          account_id: string
          property_id: string
          guest_name: string
          guest_email: string | null
          guest_phone: string | null
          check_in: string
          check_out: string
          nightly_rate_cents: number
          total_cents: number
          guest_count: number
          status: Database['public']['Enums']['booking_status']
          notes: string | null
          created_by: string
          created_at: string
          updated_at: string
          source: 'staff' | 'public'
          hold_expires_at: string | null
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          cleaning_fee_cents: number
          tax_cents: number
          cancelled_at: string | null
          anonymized_at: string | null
          policy_full_refund_days: number
          policy_partial_refund_days: number
          policy_partial_refund_percent: number
          terms_accepted_at: string | null
          custom_values: Json
        }
        Insert: {
          id?: string
          account_id: string
          property_id: string
          guest_name: string
          guest_email?: string | null
          guest_phone?: string | null
          check_in: string
          check_out: string
          nightly_rate_cents: number
          total_cents: number
          guest_count?: number
          status?: Database['public']['Enums']['booking_status']
          notes?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
          source?: 'staff' | 'public'
          hold_expires_at?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          cleaning_fee_cents?: number
          tax_cents?: number
          cancelled_at?: string | null
          anonymized_at?: string | null
          policy_full_refund_days?: number
          policy_partial_refund_days?: number
          policy_partial_refund_percent?: number
          terms_accepted_at?: string | null
          custom_values?: Json
        }
        Update: {
          id?: string
          account_id?: string
          property_id?: string
          guest_name?: string
          guest_email?: string | null
          guest_phone?: string | null
          check_in?: string
          check_out?: string
          nightly_rate_cents?: number
          total_cents?: number
          guest_count?: number
          status?: Database['public']['Enums']['booking_status']
          notes?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
          source?: 'staff' | 'public'
          hold_expires_at?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          cleaning_fee_cents?: number
          tax_cents?: number
          cancelled_at?: string | null
          anonymized_at?: string | null
          policy_full_refund_days?: number
          policy_partial_refund_days?: number
          policy_partial_refund_percent?: number
          terms_accepted_at?: string | null
          custom_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'bookings_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'bookings_property_id_fkey'
            columns: ['property_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'properties'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      booking_payments: {
        Row: {
          id: string
          account_id: string
          booking_id: string
          amount_cents: number
          paid_on: string
          kind: Database['public']['Enums']['booking_payment_kind']
          method: Database['public']['Enums']['payment_method']
          note: string | null
          created_by: string
          edited_at: string | null
          edited_by: string | null
          created_at: string
          updated_at: string
          stripe_payment_intent_id: string | null
          stripe_refund_id: string | null
        }
        Insert: {
          id?: string
          account_id: string
          booking_id: string
          amount_cents: number
          paid_on: string
          kind?: Database['public']['Enums']['booking_payment_kind']
          method: Database['public']['Enums']['payment_method']
          note?: string | null
          created_by: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
          stripe_payment_intent_id?: string | null
          stripe_refund_id?: string | null
        }
        Update: {
          id?: string
          account_id?: string
          booking_id?: string
          amount_cents?: number
          paid_on?: string
          kind?: Database['public']['Enums']['booking_payment_kind']
          method?: Database['public']['Enums']['payment_method']
          note?: string | null
          created_by?: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
          stripe_payment_intent_id?: string | null
          stripe_refund_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'booking_payments_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'booking_payments_booking_id_fkey'
            columns: ['booking_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'bookings'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      booking_payment_audit: {
        Row: {
          id: string
          account_id: string
          payment_id: string
          booking_id: string
          action: string
          old_row: Json
          changed_by: string | null
          changed_at: string
        }
        Insert: {
          id?: string
          account_id: string
          payment_id: string
          booking_id: string
          action: string
          old_row: Json
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          payment_id?: string
          booking_id?: string
          action?: string
          old_row?: Json
          changed_by?: string | null
          changed_at?: string
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          id: string
          account_id: string | null
          name: string
          sort_order: number
          archived_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          account_id?: string | null
          name: string
          sort_order?: number
          archived_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string | null
          name?: string
          sort_order?: number
          archived_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'expense_categories_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      expenses: {
        Row: {
          id: string
          account_id: string
          property_id: string | null
          category_id: string
          amount_cents: number
          expense_date: string
          vendor: string | null
          notes: string | null
          receipt_path: string | null
          created_by: string
          edited_at: string | null
          edited_by: string | null
          created_at: string
          updated_at: string
          custom_values: Json
        }
        Insert: {
          id?: string
          account_id: string
          property_id?: string | null
          category_id: string
          amount_cents: number
          expense_date: string
          vendor?: string | null
          notes?: string | null
          receipt_path?: string | null
          created_by: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Update: {
          id?: string
          account_id?: string
          property_id?: string | null
          category_id?: string
          amount_cents?: number
          expense_date?: string
          vendor?: string | null
          notes?: string | null
          receipt_path?: string | null
          created_by?: string
          edited_at?: string | null
          edited_by?: string | null
          created_at?: string
          updated_at?: string
          custom_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'expenses_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expenses_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'expense_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expenses_property_id_fkey'
            columns: ['property_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'properties'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      expense_audit: {
        Row: {
          id: string
          account_id: string
          expense_id: string
          action: string
          old_row: Json
          changed_by: string | null
          changed_at: string
        }
        Insert: {
          id?: string
          account_id: string
          expense_id: string
          action: string
          old_row: Json
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          expense_id?: string
          action?: string
          old_row?: Json
          changed_by?: string | null
          changed_at?: string
        }
        Relationships: []
      }
      property_photos: {
        Row: {
          id: string
          account_id: string
          property_id: string
          storage_path: string
          sort_order: number
          alt_text: string | null
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          account_id: string
          property_id: string
          storage_path: string
          sort_order?: number
          alt_text?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          property_id?: string
          storage_path?: string
          sort_order?: number
          alt_text?: string | null
          created_by?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'property_photos_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'property_photos_property_id_fkey'
            columns: ['property_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'properties'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      stripe_events: {
        Row: {
          event_id: string
          type: string
          received_at: string
          processed_at: string | null
          result: string | null
          reason: string | null
          booking_id: string | null
        }
        Insert: {
          event_id: string
          type: string
          received_at?: string
          processed_at?: string | null
          result?: string | null
          reason?: string | null
          booking_id?: string | null
        }
        Update: {
          event_id?: string
          type?: string
          received_at?: string
          processed_at?: string | null
          result?: string | null
          reason?: string | null
          booking_id?: string | null
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          key: string
          window_start: string
          hits: number
        }
        Insert: {
          key: string
          window_start: string
          hits?: number
        }
        Update: {
          key?: string
          window_start?: string
          hits?: number
        }
        Relationships: []
      }
      property_booking_settings: {
        Row: {
          property_id: string
          account_id: string
          timezone: string
          checkin_instructions: string | null
          pre_arrival_enabled: boolean
          checkin_instructions_enabled: boolean
          thank_you_enabled: boolean
          pre_arrival_days_before: number
          pre_arrival_send_hour: number
          checkin_instructions_days_before: number
          checkin_instructions_send_hour: number
          thank_you_days_after: number
          thank_you_send_hour: number
          confirmation_template: string | null
          pre_arrival_template: string | null
          checkin_instructions_template: string | null
          thank_you_template: string | null
          cancellation_template: string | null
          full_refund_days: number
          partial_refund_days: number
          partial_refund_percent: number
          created_at: string
          updated_at: string
        }
        Insert: {
          property_id: string
          account_id: string
          timezone?: string
          checkin_instructions?: string | null
          pre_arrival_enabled?: boolean
          checkin_instructions_enabled?: boolean
          thank_you_enabled?: boolean
          pre_arrival_days_before?: number
          pre_arrival_send_hour?: number
          checkin_instructions_days_before?: number
          checkin_instructions_send_hour?: number
          thank_you_days_after?: number
          thank_you_send_hour?: number
          confirmation_template?: string | null
          pre_arrival_template?: string | null
          checkin_instructions_template?: string | null
          thank_you_template?: string | null
          cancellation_template?: string | null
          full_refund_days?: number
          partial_refund_days?: number
          partial_refund_percent?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          property_id?: string
          account_id?: string
          timezone?: string
          checkin_instructions?: string | null
          pre_arrival_enabled?: boolean
          checkin_instructions_enabled?: boolean
          thank_you_enabled?: boolean
          pre_arrival_days_before?: number
          pre_arrival_send_hour?: number
          checkin_instructions_days_before?: number
          checkin_instructions_send_hour?: number
          thank_you_days_after?: number
          thank_you_send_hour?: number
          confirmation_template?: string | null
          pre_arrival_template?: string | null
          checkin_instructions_template?: string | null
          thank_you_template?: string | null
          cancellation_template?: string | null
          full_refund_days?: number
          partial_refund_days?: number
          partial_refund_percent?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'property_booking_settings_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'property_booking_settings_property_fkey'
            columns: ['property_id', 'account_id']
            isOneToOne: true
            referencedRelation: 'properties'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      booking_settings: {
        Row: {
          account_id: string
          notify_owner_on_booking: boolean
          owner_notification_email: string | null
          guest_data_retention_months: number
          stays_indexable: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          account_id: string
          notify_owner_on_booking?: boolean
          owner_notification_email?: string | null
          guest_data_retention_months?: number
          stays_indexable?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          notify_owner_on_booking?: boolean
          owner_notification_email?: string | null
          guest_data_retention_months?: number
          stays_indexable?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'booking_settings_account_id_fkey'
            columns: ['account_id']
            isOneToOne: true
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      // Read-only for staff (RLS select only). Written by the service-role functions.
      booking_emails: {
        Row: {
          id: string
          account_id: string
          booking_id: string
          email_type: 'confirmation' | 'pre_arrival' | 'checkin_instructions' | 'thank_you' | 'owner_new_booking' | 'cancellation'
          status: 'sending' | 'sent' | 'failed' | 'skipped'
          attempts: number
          claimed_at: string
          sent_at: string | null
          provider_id: string | null
          last_error: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          account_id: string
          booking_id: string
          email_type: 'confirmation' | 'pre_arrival' | 'checkin_instructions' | 'thank_you' | 'owner_new_booking' | 'cancellation'
          status?: 'sending' | 'sent' | 'failed' | 'skipped'
          attempts?: number
          claimed_at?: string
          sent_at?: string | null
          provider_id?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          booking_id?: string
          email_type?: 'confirmation' | 'pre_arrival' | 'checkin_instructions' | 'thank_you' | 'owner_new_booking' | 'cancellation'
          status?: 'sending' | 'sent' | 'failed' | 'skipped'
          attempts?: number
          claimed_at?: string
          sent_at?: string | null
          provider_id?: string | null
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'booking_emails_booking_fkey'
            columns: ['booking_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'bookings'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      // 6B-1: per-account roles. Members read; writes need admin.update (RLS + guard triggers).
      account_roles: {
        Row: {
          id: string
          account_id: string
          name: string
          description: string | null
          is_system: boolean
          created_at: string
        }
        Insert: {
          id?: string
          account_id: string
          name: string
          description?: string | null
          is_system?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          name?: string
          description?: string | null
          is_system?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'account_roles_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      role_permissions: {
        Row: {
          role_id: string
          account_id: string
          entity: Database['public']['Enums']['admin_entity']
          can_create: boolean
          can_read: boolean
          can_update: boolean
          can_delete: boolean
        }
        Insert: {
          role_id: string
          // Filled from the role by a trigger when omitted.
          account_id?: string
          entity: Database['public']['Enums']['admin_entity']
          can_create?: boolean
          can_read?: boolean
          can_update?: boolean
          can_delete?: boolean
        }
        Update: {
          role_id?: string
          account_id?: string
          entity?: Database['public']['Enums']['admin_entity']
          can_create?: boolean
          can_read?: boolean
          can_update?: boolean
          can_delete?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'role_permissions_role_fkey'
            columns: ['role_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'account_roles'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      // Append-only. Read-only for clients (admin.read or platform admin); written by triggers only.
      audit_log: {
        Row: {
          id: string
          account_id: string
          actor_user_id: string | null
          entity: string
          record_id: string | null
          action: 'insert' | 'update' | 'delete'
          old_data: Json | null
          new_data: Json | null
          changed_at: string
        }
        Insert: {
          id?: string
          account_id: string
          actor_user_id?: string | null
          entity: string
          record_id?: string | null
          action: 'insert' | 'update' | 'delete'
          old_data?: Json | null
          new_data?: Json | null
          changed_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          actor_user_id?: string | null
          entity?: string
          record_id?: string | null
          action?: 'insert' | 'update' | 'delete'
          old_data?: Json | null
          new_data?: Json | null
          changed_at?: string
        }
        Relationships: []
      }
      // 6B-2: members read; writes need admin.update (RLS). updated_by / updated_at are always set by a trigger.
      // Key format: ^[a-z][a-z0-9_]{1,48}$. Missing flag = false (see Functions.feature_flag).
      feature_flags: {
        Row: {
          account_id: string
          key: string
          enabled: boolean
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          key: string
          enabled?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          key?: string
          enabled?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'feature_flags_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      // 6B-3: per-account custom field definitions. Members read; INSERT/UPDATE need admin.update; no DELETE (archive).
      // key: ^[a-z][a-z0-9_]{1,40}$, immutable. field_type is locked once a record stores a value. options only for
      // 'choice' (CustomFieldOption[]). archived_at / created_at / updated_at / updated_by are set by the database.
      custom_field_defs: {
        Row: {
          id: string
          account_id: string
          entity: CustomFieldEntity
          key: string
          label: string
          field_type: CustomFieldType
          required: boolean
          visible: boolean
          read_only: boolean
          help_text: string | null
          options: Json | null
          sort_order: number
          archived_at: string | null
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          account_id: string
          entity: CustomFieldEntity
          key: string
          label: string
          field_type: CustomFieldType
          required?: boolean
          visible?: boolean
          read_only?: boolean
          help_text?: string | null
          options?: Json | null
          sort_order?: number
          archived_at?: string | null
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          account_id?: string
          entity?: CustomFieldEntity
          key?: string
          label?: string
          field_type?: CustomFieldType
          required?: boolean
          visible?: boolean
          read_only?: boolean
          help_text?: string | null
          options?: Json | null
          sort_order?: number
          archived_at?: string | null
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'custom_field_defs_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      // 6B-4: saved list views (presentation only, NOT security). Read: rows for everyone (role_id null) or your own role;
      // admin.read/update see all. Writes need admin.update. Shapes: SavedViewColumns, SavedViewSort, SavedViewFilter.
      saved_views: {
        Row: {
          id: string
          account_id: string
          entity: ViewEntity
          name: string
          columns: Json
          sort: Json | null
          filter: Json
          role_id: string | null
          is_default: boolean
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          account_id: string
          entity: ViewEntity
          name: string
          columns: Json
          sort?: Json | null
          filter?: Json
          role_id?: string | null
          is_default?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          entity?: ViewEntity
          name?: string
          columns?: Json
          sort?: Json | null
          filter?: Json
          role_id?: string | null
          is_default?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'saved_views_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'saved_views_role_fkey'
            columns: ['role_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'account_roles'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      // 6B-4: form section/field order per record type and role (presentation only, NOT security; the app must never hide
      // a required field). Unique per (account_id, entity, role_id) with null counted as a value. Shape: FormLayout.
      form_layouts: {
        Row: {
          id: string
          account_id: string
          entity: ViewEntity
          role_id: string | null
          layout: Json
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          account_id: string
          entity: ViewEntity
          role_id?: string | null
          layout: Json
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          entity?: ViewEntity
          role_id?: string | null
          layout?: Json
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'form_layouts_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'form_layouts_role_fkey'
            columns: ['role_id', 'account_id']
            isOneToOne: false
            referencedRelation: 'account_roles'
            referencedColumns: ['id', 'account_id']
          },
        ]
      }
      // 6B-4: sidebar order / rename / hide (presentation only; routes stay protected). One row per account. id is
      // generated from account_id (never send it). Shape: NavItem[].
      nav_settings: {
        Row: {
          account_id: string
          id: string
          items: Json
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          id?: never
          items: Json
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          id?: never
          items?: Json
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'nav_settings_account_id_fkey'
            columns: ['account_id']
            isOneToOne: true
            referencedRelation: 'accounts'
            referencedColumns: ['id']
          },
        ]
      }
      // 6B-2: GLOBAL. No API role has any privilege on this table. Written only through the service-role function
      // record_job_run; read only through admin_system_health. Listed here for completeness, do not query it.
      job_runs: {
        Row: {
          id: string
          job: 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook'
          started_at: string
          finished_at: string
          ok: boolean
          summary: Json
          error: string | null
        }
        Insert: {
          id?: string
          job: 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook'
          started_at: string
          finished_at?: string
          ok: boolean
          summary?: Json
          error?: string | null
        }
        Update: {
          id?: string
          job?: 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook'
          started_at?: string
          finished_at?: string
          ok?: boolean
          summary?: Json
          error?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bootstrap_account: {
        Args: {
          p_account_name: string
          p_email: string
          p_full_name: string
        }
        Returns: string
      }
      accept_invite: {
        Args: {
          p_token: string
        }
        Returns: string
      }
      sync_user_profile: {
        Args: {
          p_email: string
          p_full_name: string
        }
        Returns: undefined
      }
      lease_balances: {
        Args: {
          p_as_of: string
        }
        Returns: {
          lease_id: string
          account_id: string
          property_id: string
          primary_tenant_id: string
          status: Database['public']['Enums']['lease_status']
          monthly_rent_cents: number
          due_day: number
          period_month: string
          rent_due_this_month_cents: number
          paid_this_month_cents: number
          billed_to_date_cents: number
          paid_to_date_cents: number
          outstanding_cents: number
          past_due_cents: number
          is_overdue: boolean
          next_due_date: string | null
        }[]
      }
      booking_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          booking_id: string
          account_id: string
          property_id: string
          status: Database['public']['Enums']['booking_status']
          check_in: string
          check_out: string
          nights: number
          total_cents: number
          received_cents: number
          refunded_cents: number
          paid_cents: number
          balance_due_cents: number
        }[]
      }
      booking_month_stats: {
        Args: {
          p_month: string
        }
        Returns: {
          property_id: string
          account_id: string
          month_start: string
          days_in_month: number
          nights_booked: number
          revenue_cents: number
        }[]
      }
      report_property_pnl: {
        Args: {
          p_from: string
          p_to: string
        }
        Returns: {
          property_id: string
          account_id: string
          rent_income_cents: number
          booking_income_cents: number
          income_cents: number
          expense_cents: number
          net_cents: number
        }[]
      }
      report_expense_categories: {
        Args: {
          p_from: string
          p_to: string
        }
        Returns: {
          account_id: string
          property_id: string | null
          category_id: string
          expense_cents: number
          expense_count: number
        }[]
      }
      public_list_stays: {
        Args: Record<PropertyKey, never>
        Returns: {
          slug: string
          title: string
          city: string
          state: string
          nightly_rate_cents: number
          cleaning_fee_cents: number
          tax_percent: number
          max_guests: number
          cover_photo_path: string | null
          cover_photo_alt: string | null
        }[]
      }
      public_get_stay: {
        Args: {
          p_slug: string
        }
        Returns: {
          slug: string
          title: string
          description: string | null
          city: string
          state: string
          nightly_rate_cents: number
          cleaning_fee_cents: number
          tax_percent: number
          max_guests: number
          check_in_time: string
          check_out_time: string
          photos: Json
        }[]
      }
      public_stay_cancellation_policy: {
        Args: {
          p_slug: string
        }
        Returns: {
          full_refund_days: number
          partial_refund_days: number
          partial_refund_percent: number
        }[]
      }
      public_stay_unavailable_dates: {
        Args: {
          p_slug: string
          p_from: string
          p_to: string
        }
        Returns: {
          check_in: string
          check_out: string
        }[]
      }
      // Service-role only (EXECUTE revoked from anon/authenticated). Call from server-only code.
      create_public_booking_hold: {
        Args: {
          p_slug: string
          p_check_in: string
          p_check_out: string
          p_guests: number
          p_name: string
          p_email: string
          p_phone?: string | null
          p_hold_minutes?: number
          p_ip_hash?: string | null
        }
        Returns: {
          booking_id: string | null
          error_code: string | null
          property_title: string | null
          nights: number | null
          nightly_rate_cents: number | null
          cleaning_fee_cents: number | null
          subtotal_cents: number | null
          tax_cents: number | null
          total_cents: number | null
          hold_expires_at: string | null
        }[]
      }
      attach_checkout_session: {
        Args: {
          p_booking_id: string
          p_session_id: string
        }
        Returns: boolean
      }
      confirm_booking_payment: {
        Args: {
          p_event_id: string
          p_session_id: string | null
          p_payment_intent_id: string
          p_amount_cents: number
          p_event_type?: string
          p_booking_id?: string | null
        }
        Returns: {
          result: string
          reason: string | null
          booking_id: string | null
          guest_email: string | null
        }[]
      }
      release_booking_hold: {
        Args: {
          p_booking_id?: string | null
          p_session_id?: string | null
        }
        Returns: boolean
      }
      expire_stale_holds: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_booking_for_confirmation: {
        Args: {
          p_booking_id: string
          p_email?: string | null
        }
        Returns: {
          booking_id: string
          status: string
          property_title: string
          city: string
          state: string
          check_in: string
          check_out: string
          check_in_time: string
          check_out_time: string
          guests: number
          guest_name: string
          nights: number
          nightly_rate_cents: number
          cleaning_fee_cents: number
          tax_cents: number
          total_cents: number
          hold_expires_at: string | null
        }[]
      }
      // 5c: service-role only (EXECUTE revoked from anon/authenticated). Call from server-only code.
      claim_due_emails: {
        Args: {
          p_limit?: number
          p_now?: string
        }
        Returns: {
          email_id: string
          booking_id: string
          email_type: 'confirmation' | 'pre_arrival' | 'checkin_instructions' | 'thank_you' | 'owner_new_booking' | 'cancellation'
          attempts: number
          to_email: string | null
          guest_name: string
          guest_first_name: string
          guest_email: string | null
          property_title: string | null
          address_line1: string
          address_line2: string | null
          city: string
          state: string
          postal_code: string
          timezone: string
          check_in: string
          check_out: string
          check_in_time: string
          check_out_time: string
          nights: number
          guests: number
          nightly_rate_cents: number
          cleaning_fee_cents: number
          tax_cents: number
          total_cents: number
          paid_cents: number
          refunded_cents: number
          checkin_instructions: string | null
          template_text: string | null
          full_refund_days: number
          partial_refund_days: number
          partial_refund_percent: number
        }[]
      }
      mark_email_result: {
        Args: {
          p_booking_id: string
          p_email_type: string
          p_ok: boolean | null
          p_provider_id?: string | null
          p_error?: string | null
        }
        Returns: boolean
      }
      compute_refund_cents: {
        Args: {
          p_booking_id: string
          p_as_of?: string
        }
        Returns: number
      }
      get_booking_refund_context: {
        Args: {
          p_booking_id: string
        }
        Returns: {
          booking_id: string
          status: string
          stripe_payment_intent_id: string | null
          paid_cents: number
          refunded_cents: number
          refundable_cents: number
          check_in: string
          property_timezone: string
        }[]
      }
      record_booking_refund: {
        Args: {
          p_booking_id: string
          p_amount_cents: number
          p_stripe_refund_id: string
          p_reason?: string | null
        }
        Returns: {
          result: 'recorded' | 'duplicate' | 'invalid_input' | 'not_found' | 'exceeds_refundable'
          booking_id: string | null
          refunded_cents: number | null
          refundable_cents: number | null
        }[]
      }
      anonymize_old_guest_data: {
        Args: {
          p_months?: number | null
        }
        Returns: number
      }
      // 6B-1: callable by authenticated users; permission-checked inside (admin.read / admin.update or platform admin).
      // Errors: 42501 permission_denied, 28000 not authenticated, AR001 last_owner, AR002 cannot change own role,
      // AR003 role_above_your_permissions, AR004 system role / role in use, AR005 role_not_found | member_not_found.
      admin_list_members: {
        Args: {
          p_account_id: string
        }
        Returns: {
          user_id: string
          email: string | null
          full_name: string | null
          role: string
          role_id: string | null
          role_name: string | null
          joined_at: string
          is_self: boolean
        }[]
      }
      admin_set_member_role: {
        Args: {
          p_account_id: string
          p_user_id: string
          p_role_id: string
        }
        Returns: undefined
      }
      // 6B-1 follow-up: caller-only (user taken from the JWT, no user id arg). Authenticated only.
      // Empty array when not a member. Owner = all four flags true for every entity. Ordered by entity.
      my_permissions: {
        Args: {
          p_account_id: string
        }
        Returns: {
          entity: string
          can_create: boolean
          can_read: boolean
          can_update: boolean
          can_delete: boolean
        }[]
      }
      am_platform_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      // 6B-2: invoker function (RLS applies). false when the flag is missing or belongs to another account.
      // EXECUTE: authenticated and service_role.
      feature_flag: {
        Args: {
          p_account_id: string
          p_key: string
        }
        Returns: boolean
      }
      // 6B-2: SERVICE ROLE ONLY. Returns the new row id. Errors (SQLSTATE 22023): invalid_job, ok_required,
      // summary_must_be_counts (p_summary must be a JSON object of numbers only, max 20 snake_case keys).
      // p_error is truncated to 500 chars. Keeps the newest 200 rows per job.
      record_job_run: {
        Args: {
          p_job: 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook'
          p_started_at: string | null
          p_finished_at: string | null
          p_ok: boolean
          p_summary?: Json
          p_error?: string | null
        }
        Returns: string
      }
      // 6B-3: invoker function (RLS applies). Members of the account only. Ordered by entity, sort_order. Backend may
      // also select from custom_field_defs directly.
      list_custom_field_defs: {
        Args: {
          p_account_id: string
          p_entity?: CustomFieldEntity | null
          p_include_archived?: boolean
        }
        Returns: Database['public']['Tables']['custom_field_defs']['Row'][]
      }
      // 6B-2: authenticated. Needs admin.read in the account or platform admin, else 42501. Shape: AdminSystemHealth.
      admin_system_health: {
        Args: {
          p_account_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      account_role: 'owner' | 'member'
      invite_status: 'pending' | 'accepted' | 'revoked'
      property_type: 'long_term_rental' | 'short_term_rental' | 'personal_holding'
      property_status: 'active' | 'vacant' | 'under_renovation' | 'sold'
      lease_status: 'upcoming' | 'active' | 'ended'
      payment_method: 'cash' | 'check' | 'transfer' | 'other'
      booking_status: 'confirmed' | 'cancelled' | 'pending_payment' | 'expired'
      booking_payment_kind: 'deposit' | 'payment' | 'refund'
      admin_entity: 'properties' | 'tenants' | 'leases' | 'bookings' | 'expenses' | 'reports' | 'settings' | 'admin'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// Shape of the jsonb returned by admin_system_health (cast the Json result to this after validating).
export type AdminJobName = 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook'
export type AdminJobHealth = {
  finishedAt: string | null
  ok: boolean | null
  error: string | null
  lastSuccessAt: string | null
}
export type AdminSystemHealth = {
  db: 'ok'
  lastStripeEvent: { at: string; type: string; scope: 'global' | 'account' } | null
  emails: { pending: number; failedLast7Days: number; lastSentAt: string | null }
  holds: { activePendingPayments: number }
  jobs: Record<AdminJobName, AdminJobHealth> | null
}

// 6B-3: custom fields. Values live in `custom_values` (Json in the table types so regenerated types match);
// narrow with these after validating on the server. Shapes per field_type: text/long_text string, number number,
// money_cents whole number of cents (0..1000000000), date 'YYYY-MM-DD', boolean boolean, choice option value string.
// null or an absent key = no value.
export type CustomFieldEntity = 'properties' | 'tenants' | 'leases' | 'bookings' | 'expenses'
export type CustomFieldType = 'text' | 'long_text' | 'number' | 'date' | 'boolean' | 'choice' | 'money_cents'
export type CustomFieldOption = { value: string; label: string; archived?: boolean }
export type CustomValue = string | number | boolean | null
export type CustomValues = Record<string, CustomValue>
// Database error codes (SQLSTATE) raised for custom fields.
export type CustomFieldErrorCode =
  | 'CF001' | 'CF002' | 'CF003' | 'CF004' | 'CF005' | 'CF006' | 'CF007' | 'CF008'
  | 'CF010' | 'CF011' | 'CF012' | 'CF013' | 'CF014' | 'CF015' | 'CF016'

// 6B-4: saved views, form layouts, menu settings. The jsonb columns are Json in the table types; narrow with these.
// A column/field key matches ^(custom.)?[a-z][a-z0-9_]{0,40}$ ('custom.<key>' is a custom field).
export type ViewEntity = CustomFieldEntity
export type SavedViewColumns = string[]
export type SavedViewSort = { key: string; dir: 'asc' | 'desc' }
export type SavedViewFilter = Record<string, CustomValue | CustomValue[]>
export type FormLayout = { sections: { title: string; fields: string[] }[]; hidden: string[] }
export type NavItemKey =
  | 'dashboard' | 'properties' | 'tenants' | 'leases' | 'bookings' | 'expenses' | 'reports' | 'account'
export type NavItem = { key: NavItemKey; label?: string; hidden: boolean }
// Database error codes (SQLSTATE) raised by the 6B-4 guards.
export type ViewSettingsErrorCode =
  | 'VW001' | 'VW002' | 'VW003' | 'VW004' | 'VW005' | 'VW006' | 'VW007'
  | 'VW008' | 'VW009' | 'VW010' | 'VW011' | 'VW012' | 'VW013'

type PublicSchema = Database['public']

export type Tables<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Row']

export type TablesInsert<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Insert']

export type TablesUpdate<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Update']

export type Enums<T extends keyof PublicSchema['Enums']> =
  PublicSchema['Enums'][T]

export const Constants = {
  public: {
    Enums: {
      account_role: ['owner', 'member'],
      invite_status: ['pending', 'accepted', 'revoked'],
      property_type: ['long_term_rental', 'short_term_rental', 'personal_holding'],
      property_status: ['active', 'vacant', 'under_renovation', 'sold'],
      lease_status: ['upcoming', 'active', 'ended'],
      payment_method: ['cash', 'check', 'transfer', 'other'],
      booking_status: ['confirmed', 'cancelled', 'pending_payment', 'expired'],
      booking_payment_kind: ['deposit', 'payment', 'refund'],
      admin_entity: ['properties', 'tenants', 'leases', 'bookings', 'expenses', 'reports', 'settings', 'admin'],
    },
  },
} as const
