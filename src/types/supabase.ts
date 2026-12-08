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
      accounts_memberships: {
        Row: {
          id: string
          account_id: string
          user_id: string
          role: Database['public']['Enums']['account_role']
          created_at: string
        }
        Insert: {
          id?: string
          account_id: string
          user_id: string
          role?: Database['public']['Enums']['account_role']
          created_at?: string
        }
        Update: {
          id?: string
          account_id?: string
          user_id?: string
          role?: Database['public']['Enums']['account_role']
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'accounts_memberships_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'accounts'
            referencedColumns: ['id']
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
    }
    Enums: {
      account_role: 'owner' | 'member'
      invite_status: 'pending' | 'accepted' | 'revoked'
      property_type: 'long_term_rental' | 'short_term_rental' | 'personal_holding'
      property_status: 'active' | 'vacant' | 'under_renovation' | 'sold'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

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
    },
  },
} as const
