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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_broadcasts: {
        Row: {
          audience: string
          body: string
          created_at: string
          id: string
          recipient_count: number
          sent_by: string
          title: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          body: string
          created_at?: string
          id?: string
          recipient_count?: number
          sent_by: string
          title: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          id?: string
          recipient_count?: number
          sent_by?: string
          title?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          conversation_id: string | null
          created_at: string
          email: string
          handled: boolean
          id: string
          message: string
          name: string
          priority: string
          sender_id: string | null
          status: string
          topic: string | null
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          email: string
          handled?: boolean
          id?: string
          message: string
          name: string
          priority?: string
          sender_id?: string | null
          status?: string
          topic?: string | null
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          email?: string
          handled?: boolean
          id?: string
          message?: string
          name?: string
          priority?: string
          sender_id?: string | null
          status?: string
          topic?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          buyer_deleted_at: string | null
          buyer_id: string
          created_at: string
          id: string
          last_message_at: string
          listing_id: string | null
          seller_deleted_at: string | null
          seller_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_deleted_at?: string | null
          buyer_id: string
          created_at?: string
          id?: string
          last_message_at?: string
          listing_id?: string | null
          seller_deleted_at?: string | null
          seller_id: string
          updated_at?: string
        }
        Update: {
          buyer_deleted_at?: string | null
          buyer_id?: string
          created_at?: string
          id?: string
          last_message_at?: string
          listing_id?: string | null
          seller_deleted_at?: string | null
          seller_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_analytics_events: {
        Row: {
          created_at: string
          entity_id: string
          event_date: string
          event_type: string
          id: number
          listing_id: string | null
          seller_id: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          event_date?: string
          event_type: string
          id?: never
          listing_id?: string | null
          seller_id: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          event_date?: string
          event_type?: string
          id?: never
          listing_id?: string | null
          seller_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_analytics_events_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_analytics_events_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_code_reservations: {
        Row: {
          created_at: string
          discount_code_id: string
          expires_at: string
          order_id: string
          stripe_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_code_id: string
          expires_at?: string
          order_id: string
          stripe_session_id?: string | null
        }
        Update: {
          created_at?: string
          discount_code_id?: string
          expires_at?: string
          order_id?: string
          stripe_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discount_code_reservations_discount_code_id_fkey"
            columns: ["discount_code_id"]
            isOneToOne: false
            referencedRelation: "discount_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_code_reservations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_codes: {
        Row: {
          active: boolean
          amount: number
          code: string
          created_at: string
          id: string
          kind: string
          max_uses: number | null
          owner_id: string | null
          scope: string
          used_count: number
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount: number
          code: string
          created_at?: string
          id?: string
          kind?: string
          max_uses?: number | null
          owner_id?: string | null
          scope?: string
          used_count?: number
          valid_from?: string
          valid_until?: string | null
        }
        Update: {
          active?: boolean
          amount?: number
          code?: string
          created_at?: string
          id?: string
          kind?: string
          max_uses?: number | null
          owner_id?: string | null
          scope?: string
          used_count?: number
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      disputes: {
        Row: {
          ai_handled: boolean
          conversation_id: string | null
          created_at: string
          id: string
          opened_by: string
          order_id: string
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          seller_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          ai_handled?: boolean
          conversation_id?: string | null
          created_at?: string
          id?: string
          opened_by: string
          order_id: string
          reason: string
          resolution_note?: string | null
          resolved_at?: string | null
          seller_id?: string | null
          status?: string
        }
        Update: {
          ai_handled?: boolean
          conversation_id?: string | null
          created_at?: string
          id?: string
          opened_by?: string
          order_id?: string
          reason?: string
          resolution_note?: string | null
          resolved_at?: string | null
          seller_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "disputes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          id: string
          listing_id: string | null
          shop_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id?: string | null
          shop_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string | null
          shop_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      featured_shops: {
        Row: {
          created_at: string
          id: string
          position: number
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          position?: number
          shop_id: string
        }
        Update: {
          created_at?: string
          id?: string
          position?: number
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "featured_shops_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founder_broadcasts: {
        Row: {
          body: string
          created_at: string
          founder_id: string
          id: string
          segment: string
          target_user_ids: string[] | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          founder_id: string
          id?: string
          segment?: string
          target_user_ids?: string[] | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          founder_id?: string
          id?: string
          segment?: string
          target_user_ids?: string[] | null
          title?: string
        }
        Relationships: []
      }
      founder_redeem_codes: {
        Row: {
          code: string
          code_type: string
          created_at: string
          created_by: string | null
          duration_days: number | null
          grants_role: Database["public"]["Enums"]["app_role"]
          id: string
          max_uses: number | null
          used_at: string | null
          used_by: string | null
          used_count: number
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          code_type?: string
          created_at?: string
          created_by?: string | null
          duration_days?: number | null
          grants_role?: Database["public"]["Enums"]["app_role"]
          id?: string
          max_uses?: number | null
          used_at?: string | null
          used_by?: string | null
          used_count?: number
          valid_until?: string | null
        }
        Update: {
          code?: string
          code_type?: string
          created_at?: string
          created_by?: string | null
          duration_days?: number | null
          grants_role?: Database["public"]["Enums"]["app_role"]
          id?: string
          max_uses?: number | null
          used_at?: string | null
          used_by?: string | null
          used_count?: number
          valid_until?: string | null
        }
        Relationships: []
      }
      founding_creators: {
        Row: {
          granted_at: string
          granted_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      invoice_sequences: {
        Row: {
          kind: string
          last_value: number
          year: number
        }
        ComputedFields: never
        Insert: {
          kind: string
          last_value?: number
          year: number
        }
        Update: {
          kind?: string
          last_value?: number
          year?: number
        }
        Relationships: []
      }
      launch_rate_limits: {
        Row: {
          attempt_count: number
          scope: string
          subject_id: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          scope: string
          subject_id: string
          window_started_at?: string
        }
        Update: {
          attempt_count?: number
          scope?: string
          subject_id?: string
          window_started_at?: string
        }
        Relationships: []
      }
      listing_bids: {
        Row: {
          amount_cents: number
          bidder_id: string
          created_at: string
          id: string
          listing_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          bidder_id: string
          created_at?: string
          id?: string
          listing_id: string
        }
        Update: {
          amount_cents?: number
          bidder_id?: string
          created_at?: string
          id?: string
          listing_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_bids_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_files: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          id: string
          listing_id: string
          review_status: string
          seller_id: string
          sha256: string | null
          size_bytes: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          listing_id: string
          review_status?: string
          seller_id: string
          sha256?: string | null
          size_bytes?: number | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          listing_id?: string
          review_status?: string
          seller_id?: string
          sha256?: string | null
          size_bytes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "listing_files_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_packages: {
        Row: {
          created_at: string
          delivery_days: number
          description: string
          id: string
          is_active: boolean
          listing_id: string
          name: string
          price_cents: number
          revisions: number
          seller_id: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_days: number
          description?: string
          id?: string
          is_active?: boolean
          listing_id: string
          name: string
          price_cents: number
          revisions?: number
          seller_id: string
          tier: string
        }
        Update: {
          created_at?: string
          delivery_days?: number
          description?: string
          id?: string
          is_active?: boolean
          listing_id?: string
          name?: string
          price_cents?: number
          revisions?: number
          seller_id?: string
          tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_packages_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_presaves: {
        Row: {
          created_at: string
          id: string
          listing_id: string
          notified_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id: string
          notified_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string
          notified_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_presaves_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_requirements: {
        Row: {
          created_at: string
          id: string
          listing_id: string
          position: number
          question: string
          required: boolean
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id: string
          position?: number
          question: string
          required?: boolean
          seller_id: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string
          position?: number
          question?: string
          required?: boolean
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_requirements_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_subscriptions: {
        Row: {
          buyer_id: string
          buyer_protection_cents: number
          cancel_at_period_end: boolean
          created_at: string
          currency: string
          current_period_end: string | null
          id: string
          license_type: string
          listing_id: string
          seller_id: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          unit_price_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          buyer_protection_cents: number
          cancel_at_period_end?: boolean
          created_at?: string
          currency?: string
          current_period_end?: string | null
          id?: string
          license_type?: string
          listing_id: string
          seller_id: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          unit_price_cents: number
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          buyer_protection_cents?: number
          cancel_at_period_end?: boolean
          created_at?: string
          currency?: string
          current_period_end?: string | null
          id?: string
          license_type?: string
          listing_id?: string
          seller_id?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          unit_price_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_subscriptions_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          auction_current_bid_cents: number | null
          auction_current_bidder_id: string | null
          auction_ends_at: string | null
          auction_min_increment_cents: number
          auction_sold_at: string | null
          auction_start_cents: number | null
          billing_interval: string
          boost_stripe_session_id: string | null
          boosted_at: string | null
          boosted_until: string | null
          category: string | null
          commercial_price_cents: number
          compatibility: string | null
          condition: string | null
          cover_url: string | null
          created_at: string
          currency: string
          description: string | null
          external_download_provider: string | null
          external_download_url: string | null
          external_file_info: Json | null
          favorites_count: number
          generates_license_key: boolean
          has_commercial_license: boolean
          id: string
          images: string[]
          kind: Database["public"]["Enums"]["listing_kind"]
          license_commercial_text: string | null
          license_standard_text: string | null
          lifecycle_reset_at: string | null
          location: string | null
          moderation_at: string | null
          moderation_note: string | null
          moderation_status: string
          order_bump_listing_id: string | null
          pause_reason: string | null
          paused_until: string | null
          price_cents: number
          price_model: string
          processing_time: string | null
          publish_at: string | null
          sale_type: string
          seller_id: string
          shipping_carrier: string | null
          shipping_mode: string
          shipping_price_cents: number
          slug: string | null
          status: Database["public"]["Enums"]["listing_status"]
          stock: number | null
          stripe_price_id: string | null
          tags: string[]
          title: string
          updated_at: string
          verification_path: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          auction_current_bid_cents?: number | null
          auction_current_bidder_id?: string | null
          auction_ends_at?: string | null
          auction_min_increment_cents?: number
          auction_sold_at?: string | null
          auction_start_cents?: number | null
          billing_interval?: string
          boost_stripe_session_id?: string | null
          boosted_at?: string | null
          boosted_until?: string | null
          category?: string | null
          commercial_price_cents?: number
          compatibility?: string | null
          condition?: string | null
          cover_url?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          external_download_provider?: string | null
          external_download_url?: string | null
          external_file_info?: Json | null
          favorites_count?: number
          generates_license_key?: boolean
          has_commercial_license?: boolean
          id?: string
          images?: string[]
          kind?: Database["public"]["Enums"]["listing_kind"]
          license_commercial_text?: string | null
          license_standard_text?: string | null
          lifecycle_reset_at?: string | null
          location?: string | null
          moderation_at?: string | null
          moderation_note?: string | null
          moderation_status?: string
          order_bump_listing_id?: string | null
          pause_reason?: string | null
          paused_until?: string | null
          price_cents: number
          price_model?: string
          processing_time?: string | null
          publish_at?: string | null
          sale_type?: string
          seller_id: string
          shipping_carrier?: string | null
          shipping_mode?: string
          shipping_price_cents?: number
          slug?: string | null
          status?: Database["public"]["Enums"]["listing_status"]
          stock?: number | null
          stripe_price_id?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          verification_path?: string | null
          verification_status?: string
        }
        Update: {
          auction_current_bid_cents?: number | null
          auction_current_bidder_id?: string | null
          auction_ends_at?: string | null
          auction_min_increment_cents?: number
          auction_sold_at?: string | null
          auction_start_cents?: number | null
          billing_interval?: string
          boost_stripe_session_id?: string | null
          boosted_at?: string | null
          boosted_until?: string | null
          category?: string | null
          commercial_price_cents?: number
          compatibility?: string | null
          condition?: string | null
          cover_url?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          external_download_provider?: string | null
          external_download_url?: string | null
          external_file_info?: Json | null
          favorites_count?: number
          generates_license_key?: boolean
          has_commercial_license?: boolean
          id?: string
          images?: string[]
          kind?: Database["public"]["Enums"]["listing_kind"]
          license_commercial_text?: string | null
          license_standard_text?: string | null
          lifecycle_reset_at?: string | null
          location?: string | null
          moderation_at?: string | null
          moderation_note?: string | null
          moderation_status?: string
          order_bump_listing_id?: string | null
          pause_reason?: string | null
          paused_until?: string | null
          price_cents?: number
          price_model?: string
          processing_time?: string | null
          publish_at?: string | null
          sale_type?: string
          seller_id?: string
          shipping_carrier?: string | null
          shipping_mode?: string
          shipping_price_cents?: number
          slug?: string | null
          status?: Database["public"]["Enums"]["listing_status"]
          stock?: number | null
          stripe_price_id?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          verification_path?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "listings_order_bump_listing_id_fkey"
            columns: ["order_bump_listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          kind: string
          offer_id: string | null
          read_at: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          kind?: string
          offer_id?: string | null
          read_at?: string | null
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          kind?: string
          offer_id?: string | null
          read_at?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_warnings: {
        Row: {
          content_hash: string | null
          created_at: string
          created_by: string | null
          deadline_at: string | null
          id: string
          kind: string
          note: string | null
          reason: string | null
          report_id: string | null
          resolved_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          id?: string
          kind: string
          note?: string | null
          reason?: string | null
          report_id?: string | null
          resolved_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          deadline_at?: string | null
          id?: string
          kind?: string
          note?: string | null
          reason?: string | null
          report_id?: string | null
          resolved_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderation_warnings_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_commission_invoices: {
        Row: {
          commission_cents: number
          created_at: string
          id: string
          invoice_number: string
          month: number
          pro_subscription_cents: number
          protection_cents: number
          seller_id: string
          tip_fee_cents: number
          total_cents: number
          year: number
        }
        ComputedFields: never
        Insert: {
          commission_cents?: number
          created_at?: string
          id?: string
          invoice_number: string
          month: number
          pro_subscription_cents?: number
          protection_cents?: number
          seller_id: string
          tip_fee_cents?: number
          total_cents?: number
          year: number
        }
        Update: {
          commission_cents?: number
          created_at?: string
          id?: string
          invoice_number?: string
          month?: number
          pro_subscription_cents?: number
          protection_cents?: number
          seller_id?: string
          tip_fee_cents?: number
          total_cents?: number
          year?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          category: string
          created_at: string
          id: string
          link: string | null
          meta: Json | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          category?: string
          created_at?: string
          id?: string
          link?: string | null
          meta?: Json | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          id?: string
          link?: string | null
          meta?: Json | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      order_files: {
        Row: {
          file_name: string
          file_path: string
          id: string
          listing_id: string
          order_id: string
          sha256: string
          size_bytes: number
        }
        ComputedFields: never
        Insert: {
          file_name: string
          file_path: string
          id?: string
          listing_id: string
          order_id: string
          sha256: string
          size_bytes: number
        }
        Update: {
          file_name?: string
          file_path?: string
          id?: string
          listing_id?: string
          order_id?: string
          sha256?: string
          size_bytes?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_files_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          creator_tip_cents: number
          fee_rate: number | null
          fulfilled_at: string | null
          id: string
          license_key: string | null
          license_type: string
          listing_id: string
          offer_id: string | null
          order_bump_source_listing_id: string | null
          order_id: string
          payout_cents: number | null
          platform_fee_cents: number | null
          platform_tip_cents: number
          qty: number
          seller_id: string
          service_package_id: string | null
          shipping_cents: number
          tip_cents: number
          title_snapshot: string | null
          unit_price_cents: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          creator_tip_cents?: number
          fee_rate?: number | null
          fulfilled_at?: string | null
          id?: string
          license_key?: string | null
          license_type?: string
          listing_id: string
          offer_id?: string | null
          order_bump_source_listing_id?: string | null
          order_id: string
          payout_cents?: number | null
          platform_fee_cents?: number | null
          platform_tip_cents?: number
          qty?: number
          seller_id: string
          service_package_id?: string | null
          shipping_cents?: number
          tip_cents?: number
          title_snapshot?: string | null
          unit_price_cents: number
        }
        Update: {
          created_at?: string
          creator_tip_cents?: number
          fee_rate?: number | null
          fulfilled_at?: string | null
          id?: string
          license_key?: string | null
          license_type?: string
          listing_id?: string
          offer_id?: string | null
          order_bump_source_listing_id?: string | null
          order_id?: string
          payout_cents?: number | null
          platform_fee_cents?: number | null
          platform_tip_cents?: number
          qty?: number
          seller_id?: string
          service_package_id?: string | null
          shipping_cents?: number
          tip_cents?: number
          title_snapshot?: string | null
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_bump_source_listing_id_fkey"
            columns: ["order_bump_source_listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_service_package_id_fkey"
            columns: ["service_package_id"]
            isOneToOne: false
            referencedRelation: "listing_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          auction_listing_id: string | null
          buyer_card_fingerprint: string | null
          buyer_country: string | null
          buyer_id: string
          buyer_ip: string | null
          created_at: string
          currency: string
          discount_cents: number
          discount_code_id: string | null
          discount_usage_recorded: boolean
          download_consent_at: string | null
          download_consent_version: string | null
          id: string
          invoice_number: string | null
          listing_subscription_id: string | null
          paid_at: string | null
          shipping_address: Json | null
          shipping_cents: number
          shop_credit_cents: number
          status: Database["public"]["Enums"]["order_status"]
          stripe_invoice_id: string | null
          stripe_session_id: string | null
          total_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auction_listing_id?: string | null
          buyer_card_fingerprint?: string | null
          buyer_country?: string | null
          buyer_id: string
          buyer_ip?: string | null
          created_at?: string
          currency?: string
          discount_cents?: number
          discount_code_id?: string | null
          discount_usage_recorded?: boolean
          download_consent_at?: string | null
          download_consent_version?: string | null
          id?: string
          invoice_number?: string | null
          listing_subscription_id?: string | null
          paid_at?: string | null
          shipping_address?: Json | null
          shipping_cents?: number
          shop_credit_cents?: number
          status?: Database["public"]["Enums"]["order_status"]
          stripe_invoice_id?: string | null
          stripe_session_id?: string | null
          total_cents?: number
          updated_at?: string
        }
        Update: {
          auction_listing_id?: string | null
          buyer_card_fingerprint?: string | null
          buyer_country?: string | null
          buyer_id?: string
          buyer_ip?: string | null
          created_at?: string
          currency?: string
          discount_cents?: number
          discount_code_id?: string | null
          discount_usage_recorded?: boolean
          download_consent_at?: string | null
          download_consent_version?: string | null
          id?: string
          invoice_number?: string | null
          listing_subscription_id?: string | null
          paid_at?: string | null
          shipping_address?: Json | null
          shipping_cents?: number
          shop_credit_cents?: number
          status?: Database["public"]["Enums"]["order_status"]
          stripe_invoice_id?: string | null
          stripe_session_id?: string | null
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_auction_listing_id_fkey"
            columns: ["auction_listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_discount_code_id_fkey"
            columns: ["discount_code_id"]
            isOneToOne: false
            referencedRelation: "discount_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_listing_subscription_id_fkey"
            columns: ["listing_subscription_id"]
            isOneToOne: false
            referencedRelation: "listing_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          ai_api_key: string | null
          founding_year: number | null
          hero_slides: NonNullable<Json>
          id: number
          launch_notice_enabled: boolean
          moderation_mode: string
          operator_apps: NonNullable<Json>
          physical_enabled: boolean
          platform_tax_mode: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_api_key?: string | null
          founding_year?: number | null
          hero_slides?: NonNullable<Json>
          id?: number
          launch_notice_enabled?: boolean
          moderation_mode?: string
          operator_apps?: NonNullable<Json>
          physical_enabled?: boolean
          platform_tax_mode?: string
          updated_at?: string
        }
        Update: {
          ai_api_key?: string | null
          founding_year?: number | null
          hero_slides?: NonNullable<Json>
          id?: number
          launch_notice_enabled?: boolean
          moderation_mode?: string
          operator_apps?: NonNullable<Json>
          physical_enabled?: boolean
          platform_tax_mode?: string
          updated_at?: string
        }
        Relationships: []
      }
      private_offers: {
        Row: {
          accepted_at: string | null
          buyer_id: string
          conversation_id: string
          created_at: string
          created_by: string | null
          declined_at: string | null
          expires_at: string
          id: string
          listing_id: string
          note: string | null
          price_cents: number
          qty: number
          redeemed_at: string | null
          seller_id: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          buyer_id: string
          conversation_id: string
          created_at?: string
          created_by?: string | null
          declined_at?: string | null
          expires_at: string
          id?: string
          listing_id: string
          note?: string | null
          price_cents: number
          qty?: number
          redeemed_at?: string | null
          seller_id: string
          withdrawn_at?: string | null
        }
        Update: {
          accepted_at?: string | null
          buyer_id?: string
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          listing_id?: string
          note?: string | null
          price_cents?: number
          qty?: number
          redeemed_at?: string | null
          seller_id?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "private_offers_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "private_offers_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          banned: boolean
          banner_url: string | null
          bio: string | null
          campaign_opt_in: boolean
          created_at: string
          display_name: string | null
          extra_storage_steps: number
          handle: string | null
          highlight_listing_id: string | null
          id: string
          is_pro: boolean
          is_verified: boolean
          onboarding_completed: boolean
          payout_activated_at: string | null
          payout_address: string | null
          payout_enabled: boolean
          payout_iban: string | null
          payout_name: string | null
          payout_stripe_account: string | null
          pro_expires_at: string | null
          referral_code: string | null
          seller_adult_confirmed_at: string | null
          shop_badges: NonNullable<Json>
          shop_code_paused_at: string | null
          shop_imprint: string | null
          shop_sections: string[]
          shop_shipping_default: string | null
          shop_theme: NonNullable<Json>
          storage_addon_status: string | null
          storage_addon_stripe_customer_id: string | null
          storage_addon_stripe_subscription_id: string | null
          suspended_until: string | null
          tax_status: string | null
          theme_color: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          banned?: boolean
          banner_url?: string | null
          bio?: string | null
          campaign_opt_in?: boolean
          created_at?: string
          display_name?: string | null
          extra_storage_steps?: number
          handle?: string | null
          highlight_listing_id?: string | null
          id: string
          is_pro?: boolean
          is_verified?: boolean
          onboarding_completed?: boolean
          payout_activated_at?: string | null
          payout_address?: string | null
          payout_enabled?: boolean
          payout_iban?: string | null
          payout_name?: string | null
          payout_stripe_account?: string | null
          pro_expires_at?: string | null
          referral_code?: string | null
          seller_adult_confirmed_at?: string | null
          shop_badges?: NonNullable<Json>
          shop_code_paused_at?: string | null
          shop_imprint?: string | null
          shop_sections?: string[]
          shop_shipping_default?: string | null
          shop_theme?: NonNullable<Json>
          storage_addon_status?: string | null
          storage_addon_stripe_customer_id?: string | null
          storage_addon_stripe_subscription_id?: string | null
          suspended_until?: string | null
          tax_status?: string | null
          theme_color?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          banned?: boolean
          banner_url?: string | null
          bio?: string | null
          campaign_opt_in?: boolean
          created_at?: string
          display_name?: string | null
          extra_storage_steps?: number
          handle?: string | null
          highlight_listing_id?: string | null
          id?: string
          is_pro?: boolean
          is_verified?: boolean
          onboarding_completed?: boolean
          payout_activated_at?: string | null
          payout_address?: string | null
          payout_enabled?: boolean
          payout_iban?: string | null
          payout_name?: string | null
          payout_stripe_account?: string | null
          pro_expires_at?: string | null
          referral_code?: string | null
          seller_adult_confirmed_at?: string | null
          shop_badges?: NonNullable<Json>
          shop_code_paused_at?: string | null
          shop_imprint?: string | null
          shop_sections?: string[]
          shop_shipping_default?: string | null
          shop_theme?: NonNullable<Json>
          storage_addon_status?: string | null
          storage_addon_stripe_customer_id?: string | null
          storage_addon_stripe_subscription_id?: string | null
          suspended_until?: string | null
          tax_status?: string | null
          theme_color?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          code: string
          created_at: string
          id: string
          pro_purchased: boolean
          qualifying_sales: number
          referee_id: string
          referrer_id: string
          reward_granted_at: string | null
          reward_reason: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          pro_purchased?: boolean
          qualifying_sales?: number
          referee_id: string
          referrer_id: string
          reward_granted_at?: string | null
          reward_reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          pro_purchased?: boolean
          qualifying_sales?: number
          referee_id?: string
          referrer_id?: string
          reward_granted_at?: string | null
          reward_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          admin_note: string | null
          ai_handled: boolean
          created_at: string
          evidence_url: string | null
          id: string
          loss_declared_at: string | null
          loss_declared_name: string | null
          note: string | null
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          target_id: string
          target_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          ai_handled?: boolean
          created_at?: string
          evidence_url?: string | null
          id?: string
          loss_declared_at?: string | null
          loss_declared_name?: string | null
          note?: string | null
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id: string
          target_type: string
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          ai_handled?: boolean
          created_at?: string
          evidence_url?: string | null
          id?: string
          loss_declared_at?: string | null
          loss_declared_name?: string | null
          note?: string | null
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          body: string | null
          buyer_id: string
          created_at: string
          id: string
          images: string[]
          listing_id: string
          order_id: string
          rating: number
          seller_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          buyer_id: string
          created_at?: string
          id?: string
          images?: string[]
          listing_id: string
          order_id: string
          rating: number
          seller_id: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          buyer_id?: string
          created_at?: string
          id?: string
          images?: string[]
          listing_id?: string
          order_id?: string
          rating?: number
          seller_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_payment_accounts: {
        Row: {
          created_at: string
          stripe_account_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      service_delivery_files: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          id: string
          service_order_id: string
          size_bytes: number
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          service_order_id: string
          size_bytes: number
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          service_order_id?: string
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_delivery_files_service_order_id_fkey"
            columns: ["service_order_id"]
            isOneToOne: false
            referencedRelation: "service_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      service_order_events: {
        Row: {
          actor_id: string | null
          body: string
          created_at: string
          event_type: string
          id: string
          service_order_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          body?: string
          created_at?: string
          event_type: string
          id?: string
          service_order_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string
          created_at?: string
          event_type?: string
          id?: string
          service_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_order_events_service_order_id_fkey"
            columns: ["service_order_id"]
            isOneToOne: false
            referencedRelation: "service_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      service_orders: {
        Row: {
          brief_answers: NonNullable<Json>
          brief_submitted_at: string | null
          buyer_id: string
          completed_at: string | null
          created_at: string
          delivered_at: string | null
          delivery_days: number
          delivery_note: string | null
          due_at: string | null
          id: string
          listing_id: string
          listing_title: string
          order_id: string
          order_item_id: string
          package_id: string | null
          package_name: string
          price_cents: number
          requirements_snapshot: NonNullable<Json>
          revision_note: string | null
          revisions_total: number
          revisions_used: number
          seller_id: string
          status: string
          updated_at: string
          work_started_at: string | null
        }
        ComputedFields: never
        Insert: {
          brief_answers?: NonNullable<Json>
          brief_submitted_at?: string | null
          buyer_id: string
          completed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          delivery_days: number
          delivery_note?: string | null
          due_at?: string | null
          id?: string
          listing_id: string
          listing_title: string
          order_id: string
          order_item_id: string
          package_id?: string | null
          package_name: string
          price_cents: number
          requirements_snapshot?: NonNullable<Json>
          revision_note?: string | null
          revisions_total?: number
          revisions_used?: number
          seller_id: string
          status?: string
          updated_at?: string
          work_started_at?: string | null
        }
        Update: {
          brief_answers?: NonNullable<Json>
          brief_submitted_at?: string | null
          buyer_id?: string
          completed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          delivery_days?: number
          delivery_note?: string | null
          due_at?: string | null
          id?: string
          listing_id?: string
          listing_title?: string
          order_id?: string
          order_item_id?: string
          package_id?: string | null
          package_name?: string
          price_cents?: number
          requirements_snapshot?: NonNullable<Json>
          revision_note?: string | null
          revisions_total?: number
          revisions_used?: number
          seller_id?: string
          status?: string
          updated_at?: string
          work_started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_orders_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_orders_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_orders_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "listing_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          carrier: string
          delivered_at: string | null
          id: string
          order_id: string
          seller_id: string
          shipped_at: string
          status: string
          tracking_number: string
        }
        ComputedFields: never
        Insert: {
          carrier: string
          delivered_at?: string | null
          id?: string
          order_id: string
          seller_id: string
          shipped_at?: string
          status?: string
          tracking_number: string
        }
        Update: {
          carrier?: string
          delivered_at?: string | null
          id?: string
          order_id?: string
          seller_id?: string
          shipped_at?: string
          status?: string
          tracking_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_credit_reservations: {
        Row: {
          amount_cents: number
          expires_at: string
          order_id: string
          voucher_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          expires_at?: string
          order_id: string
          voucher_id: string
        }
        Update: {
          amount_cents?: number
          expires_at?: string
          order_id?: string
          voucher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_credit_reservations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_credit_reservations_voucher_id_fkey"
            columns: ["voucher_id"]
            isOneToOne: false
            referencedRelation: "shop_vouchers"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_credit_spends: {
        Row: {
          amount_cents: number
          created_at: string
          order_id: string
          voucher_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          order_id: string
          voucher_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          order_id?: string
          voucher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_credit_spends_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_credit_spends_voucher_id_fkey"
            columns: ["voucher_id"]
            isOneToOne: false
            referencedRelation: "shop_vouchers"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_vouchers: {
        Row: {
          active: boolean
          amount_cents: number
          balance_cents: number
          buyer_id: string | null
          code: string
          created_at: string
          id: string
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_cents: number
          balance_cents: number
          buyer_id?: string | null
          code: string
          created_at?: string
          id?: string
          seller_id: string
        }
        Update: {
          active?: boolean
          amount_cents?: number
          balance_cents?: number
          buyer_id?: string | null
          code?: string
          created_at?: string
          id?: string
          seller_id?: string
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_presave_listing: { Args: { _listing_id: string }; Returns: boolean }
      chat_allowed: { Args: { _a: string; _b: string }; Returns: boolean }
      check_launch_cooldown: {
        Args: {
          _max_attempts: number
          _scope: string
          _subject_id: string
          _window_seconds: number
        }
        Returns: boolean
      }
      complete_free_checkout: { Args: { _order_id: string }; Returns: boolean }
      consume_discount_code: { Args: { _code_id: string }; Returns: boolean }
      current_user_roles: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      delete_conversation_for_self: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      mark_conversation_read: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      restore_conversation_for_self: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      buyer_decide_dispute: {
        Args: { p_dispute_id: string; p_resolved: boolean }
        Returns: undefined
      }
      finalize_checkout_order: {
        Args: {
          _amount_total: number
          _buyer_country?: string
          _currency: string
          _order_id: string
          _shipping_address: Json
          _stripe_session_id: string
        }
        Returns: boolean
      }
      generate_license_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_creator_analytics: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_count: number
          event_date: string
          event_type: string
          listing_id: string
        }[]
      }
      grant_referral_bonus: {
        Args: { _reason: string; _referee: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_account_active: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_public_service: { Args: { _listing_id: string }; Returns: boolean }
      listing_has_sales: { Args: { _listing_id: string }; Returns: boolean }
      next_invoice_number: {
        Args: { _kind: string; _year: number }
        Returns: string
      }
      place_listing_bid: {
        Args: { _amount_cents: number; _listing_id: string }
        Returns: Json
      }
      prepare_shop_credit: {
        Args: { _code: string; _order_id: string; _use_credit: boolean }
        Returns: number
      }
      public_listing_bids: {
        Args: { _listing_id: string }
        Returns: {
          amount_cents: number
          bidder_name: string
          created_at: string
          id: string
        }[]
      }
      public_listing_file_info: {
        Args: { _listing_id: string }
        Returns: {
          file_name: string
          size_bytes: number
        }[]
      }
      public_listing_reviews: {
        Args: { _listing_id: string }
        Returns: {
          body: string
          buyer_id: string
          created_at: string
          id: string
          images: string[]
          listing_id: string
          order_id: string
          rating: number
          reviewer_avatar: string
          reviewer_name: string
          seller_id: string
          verified_purchase: boolean
        }[]
      }
      public_listing_sales: {
        Args: Record<PropertyKey, never>
        Returns: {
          listing_id: string
          recent_sales: number
          sales: number
        }[]
      }
      record_creator_analytics: {
        Args: {
          p_entity_id: string
          p_event_type: string
          p_visitor_id: string
        }
        Returns: undefined
      }
      record_listing_subscription_invoice: {
        Args: {
          _amount_paid: number
          _currency: string
          _stripe_invoice_id: string
          _stripe_subscription_id: string
          _subscription_id: string
        }
        Returns: string
      }
      redeem_founder_code: {
        Args: { _code: string }
        Returns: {
          message: string
          success: boolean
        }[]
      }
      redeem_shop_voucher: { Args: { _code: string }; Returns: boolean }
      release_checkout_order: {
        Args: { _order_id: string; _stripe_session_id: string }
        Returns: boolean
      }
      reserve_discount_code: {
        Args: { _code_id: string; _order_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "buyer" | "seller" | "admin" | "founder" | "beta_tester"
      listing_kind: "digital" | "service"
      listing_status: "draft" | "published" | "archived"
      order_status: "pending" | "paid" | "fulfilled" | "cancelled" | "refunded"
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
      app_role: ["buyer", "seller", "admin", "founder", "beta_tester"],
      listing_kind: ["digital", "service"],
      listing_status: ["draft", "published", "archived"],
      order_status: ["pending", "paid", "fulfilled", "cancelled", "refunded"],
    },
  },
} as const
