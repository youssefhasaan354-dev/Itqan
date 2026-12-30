export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      roles: {
        Row: {
          id: string;
          slug: string;
          name_ar: string;
          name_en: string;
          description: string | null;
          is_system: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          name_ar: string;
          name_en: string;
          description?: string | null;
          is_system?: boolean;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          name_ar?: string;
          name_en?: string;
          description?: string | null;
          is_system?: boolean;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      permissions: {
        Row: {
          id: string;
          key: string;
          module: string;
          label_ar: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          module: string;
          label_ar: string;
          created_at?: string;
        };
        Update: {
          key?: string;
          module?: string;
          label_ar?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          role_id: string;
          permission_id: string;
        };
        Insert: {
          role_id: string;
          permission_id: string;
        };
        Update: {
          role_id?: string;
          permission_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          avatar_media_id: string | null;
          bio_ar: string | null;
          role_id: string;
          is_teacher: boolean;
          teacher_title_ar: string | null;
          teacher_specialties: string[];
          teacher_slug: string | null;
          teacher_title_en: string | null;
          bio_en: string | null;
          qualifications_ar: string | null;
          qualifications_en: string | null;
          ijazah_ar: string | null;
          ijazah_en: string | null;
          experience_years: number | null;
          experience_ar: string | null;
          experience_en: string | null;
          riwayat: string[];
          languages: string[];
          teacher_photo_path: string | null;
          teacher_sort_order: number;
          teacher_public_visible: boolean;
          is_suspended: boolean;
          daily_goal_minutes: number;
          streak_count: number;
          last_active_date: string | null;
          preferred_locale: string;
          preferred_reciter_id: string | null;
          hide_name_on_certificates: boolean;
          birth_year: number | null;
          email_opt_in_reminders: boolean;
          email_unsubscribe_token: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id: string;
          full_name?: string;
          avatar_media_id?: string | null;
          bio_ar?: string | null;
          role_id: string;
          is_teacher?: boolean;
          teacher_title_ar?: string | null;
          teacher_specialties?: string[];
          is_suspended?: boolean;
          daily_goal_minutes?: number;
          streak_count?: number;
          last_active_date?: string | null;
          preferred_locale?: string;
          preferred_reciter_id?: string | null;
          birth_year?: number | null;
          email_opt_in_reminders?: boolean;
          email_unsubscribe_token?: string;
        };
        Update: {
          full_name?: string;
          avatar_media_id?: string | null;
          bio_ar?: string | null;
          role_id?: string;
          is_teacher?: boolean;
          teacher_title_ar?: string | null;
          teacher_specialties?: string[];
          teacher_slug?: string | null;
          teacher_title_en?: string | null;
          bio_en?: string | null;
          qualifications_ar?: string | null;
          qualifications_en?: string | null;
          ijazah_ar?: string | null;
          ijazah_en?: string | null;
          experience_years?: number | null;
          experience_ar?: string | null;
          experience_en?: string | null;
          riwayat?: string[];
          languages?: string[];
          teacher_photo_path?: string | null;
          teacher_sort_order?: number;
          teacher_public_visible?: boolean;
          is_suspended?: boolean;
          daily_goal_minutes?: number;
          streak_count?: number;
          last_active_date?: string | null;
          preferred_locale?: string;
          preferred_reciter_id?: string | null;
          hide_name_on_certificates?: boolean;
          birth_year?: number | null;
          email_opt_in_reminders?: boolean;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      site_settings: {
        Row: {
          id: number;
          platform_name_ar: string;
          platform_name_en: string;
          tagline_ar: string;
          logo_light_media_id: string | null;
          logo_dark_media_id: string | null;
          favicon_media_id: string | null;
          color_preset: string;
          social_links: Json;
          contact_email: string | null;
          contact_phone: string | null;
          smtp_config: Json;
          payment_provider: "paymob" | "stripe" | "free";
          payment_config_status: Json;
          feature_toggles: Json;
          maintenance_mode: boolean;
          default_locale: string;
          numeral_style: "western" | "arabic_indic";
          project_environment: "development" | "staging" | "production";
          publish_uncleared_books_in_production: boolean;
          visibility_registry: Json;
          whatsapp_number: string;
          whatsapp_message_template: string;
          default_video_open_mode: "embed" | "external";
          video_completion_threshold_pct: number;
          motion_level: "full" | "reduced" | "off";
          pwa_enabled: boolean;
          pwa_offline_packs_enabled: boolean;
          pwa_audio_offline_enabled: boolean;
          pwa_install_prompt_enabled: boolean;
          pwa_kill_switch: boolean;
          pwa_manifest_name: string;
          pwa_manifest_short_name: string;
          recitation_recording_legal_approved: boolean;
          recitation_retention_days_reviewed: number;
          recitation_retention_days_unreviewed: number;
          tagline_en: string;
          nav_config: Json;
          footer_config: Json;
          site_images: Json;
          custom_colors: Json;
          supported_locales: string[];
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          platform_name_ar?: string;
          platform_name_en?: string;
          tagline_ar?: string;
          logo_light_media_id?: string | null;
          logo_dark_media_id?: string | null;
          favicon_media_id?: string | null;
          color_preset?: string;
          social_links?: Json;
          contact_email?: string | null;
          contact_phone?: string | null;
          smtp_config?: Json;
          payment_provider?: "paymob" | "stripe" | "free";
          payment_config_status?: Json;
          feature_toggles?: Json;
          maintenance_mode?: boolean;
          default_locale?: string;
          numeral_style?: "western" | "arabic_indic";
          project_environment?: "development" | "staging" | "production";
          publish_uncleared_books_in_production?: boolean;
          visibility_registry?: Json;
          whatsapp_number?: string;
          whatsapp_message_template?: string;
          default_video_open_mode?: "embed" | "external";
          video_completion_threshold_pct?: number;
          motion_level?: "full" | "reduced" | "off";
          pwa_enabled?: boolean;
          pwa_offline_packs_enabled?: boolean;
          pwa_audio_offline_enabled?: boolean;
          pwa_install_prompt_enabled?: boolean;
          pwa_kill_switch?: boolean;
          pwa_manifest_name?: string;
          pwa_manifest_short_name?: string;
          recitation_recording_legal_approved?: boolean;
          recitation_retention_days_reviewed?: number;
          recitation_retention_days_unreviewed?: number;
          updated_by?: string | null;
        };
        Update: {
          platform_name_ar?: string;
          platform_name_en?: string;
          tagline_ar?: string;
          logo_light_media_id?: string | null;
          logo_dark_media_id?: string | null;
          favicon_media_id?: string | null;
          color_preset?: string;
          social_links?: Json;
          contact_email?: string | null;
          contact_phone?: string | null;
          smtp_config?: Json;
          payment_provider?: "paymob" | "stripe" | "free";
          payment_config_status?: Json;
          feature_toggles?: Json;
          maintenance_mode?: boolean;
          default_locale?: string;
          numeral_style?: "western" | "arabic_indic";
          project_environment?: "development" | "staging" | "production";
          publish_uncleared_books_in_production?: boolean;
          visibility_registry?: Json;
          whatsapp_number?: string;
          whatsapp_message_template?: string;
          default_video_open_mode?: "embed" | "external";
          video_completion_threshold_pct?: number;
          motion_level?: "full" | "reduced" | "off";
          pwa_enabled?: boolean;
          pwa_offline_packs_enabled?: boolean;
          pwa_audio_offline_enabled?: boolean;
          pwa_install_prompt_enabled?: boolean;
          pwa_kill_switch?: boolean;
          pwa_manifest_name?: string;
          pwa_manifest_short_name?: string;
          recitation_recording_legal_approved?: boolean;
          recitation_retention_days_reviewed?: number;
          recitation_retention_days_unreviewed?: number;
          tagline_en?: string;
          nav_config?: Json;
          footer_config?: Json;
          site_images?: Json;
          custom_colors?: Json;
          supported_locales?: string[];
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      media_assets: {
        Row: {
          id: string;
          bucket: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          width: number | null;
          height: number | null;
          duration_seconds: number | null;
          folder_path: string;
          tags: string[];
          alt_text_ar: string | null;
          status: "pending" | "ready" | "failed";
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          bucket: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          width?: number | null;
          height?: number | null;
          duration_seconds?: number | null;
          folder_path?: string;
          tags?: string[];
          alt_text_ar?: string | null;
          status?: "pending" | "ready" | "failed";
          uploaded_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          bucket?: string;
          storage_path?: string;
          file_name?: string;
          mime_type?: string;
          size_bytes?: number;
          folder_path?: string;
          tags?: string[];
          alt_text_ar?: string | null;
          status?: "pending" | "ready" | "failed";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      surahs: {
        Row: {
          number: number;
          name_ar: string;
          name_uthmani: string;
          name_en: string;
          revelation_place: "makkah" | "madinah";
          ayah_count: number;
          bismillah_pre: boolean;
          page_start: number;
          page_end: number;
        };
        Insert: {
          number: number;
          name_ar: string;
          name_uthmani: string;
          name_en: string;
          revelation_place: "makkah" | "madinah";
          ayah_count: number;
          bismillah_pre: boolean;
          page_start: number;
          page_end: number;
        };
        Update: {
          name_ar?: string;
          name_uthmani?: string;
          name_en?: string;
          revelation_place?: "makkah" | "madinah";
          ayah_count?: number;
          bismillah_pre?: boolean;
          page_start?: number;
          page_end?: number;
        };
        Relationships: [];
      };
      ayahs: {
        Row: {
          id: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          text_uthmani: string;
          text_uthmani_tajweed: string;
          text_imlaei_simple: string;
          juz: number;
          hizb: number;
          rub_el_hizb: number;
          page: number;
          sajdah: string | null;
          words_meta: Json | null;
          text_search_normalized: string | null;
        };
        Insert: {
          id: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          text_uthmani: string;
          text_uthmani_tajweed: string;
          text_imlaei_simple: string;
          juz: number;
          hizb: number;
          rub_el_hizb: number;
          page: number;
          sajdah?: string | null;
          words_meta?: Json | null;
          text_search_normalized?: string | null;
        };
        Update: {
          text_uthmani?: string;
          text_uthmani_tajweed?: string;
          text_imlaei_simple?: string;
          juz?: number;
          hizb?: number;
          rub_el_hizb?: number;
          page?: number;
          sajdah?: string | null;
          words_meta?: Json | null;
          text_search_normalized?: string | null;
        };
        Relationships: [];
      };
      reciters: {
        Row: {
          id: string;
          slug: string;
          name_ar: string;
          name_en: string;
          bio_ar: string;
          photo_path: string | null;
          style_ar: string;
          source_provider: string;
          source_id: string;
          audio_base_url: string;
          supports_word_sync: boolean;
          is_active: boolean;
          status: "draft" | "published" | "scheduled" | "archived";
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          name_ar: string;
          name_en?: string;
          bio_ar?: string;
          photo_path?: string | null;
          style_ar: string;
          source_provider: string;
          source_id: string;
          audio_base_url: string;
          supports_word_sync?: boolean;
          is_active?: boolean;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          created_by?: string | null;
        };
        Update: {
          slug?: string;
          name_ar?: string;
          name_en?: string;
          bio_ar?: string;
          photo_path?: string | null;
          style_ar?: string;
          source_provider?: string;
          source_id?: string;
          audio_base_url?: string;
          supports_word_sync?: boolean;
          is_active?: boolean;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      riwayat: {
        Row: {
          id: string;
          slug: string;
          name_ar: string;
          name_en: string;
          imam_ar: string;
          rawi_ar: string;
          ayah_count_system: string;
          description_ar: string | null;
          status: "draft" | "published" | "scheduled" | "archived";
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          name_ar: string;
          name_en: string;
          imam_ar: string;
          rawi_ar: string;
          ayah_count_system?: string;
          description_ar?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          created_by?: string | null;
        };
        Update: {
          slug?: string;
          name_ar?: string;
          name_en?: string;
          imam_ar?: string;
          rawi_ar?: string;
          ayah_count_system?: string;
          description_ar?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      mushaf_editions: {
        Row: {
          id: string;
          riwaya_id: string;
          slug: string;
          name_ar: string;
          name_en: string;
          publisher_source: string;
          license_text: string;
          layout_source: string;
          pages_count: number;
          lines_per_page: number;
          expected_surah_count: number;
          expected_ayah_count: number;
          per_surah_ayah_counts: Json;
          script_font_asset: string;
          font_storage_path: string | null;
          font_license_text: string;
          sample_verified_note: string | null;
          is_default: boolean;
          display_order: number;
          cache_version: number;
          status: "draft" | "verified" | "published";
          verified_by: string | null;
          verified_at: string | null;
          manifest_checksum: string | null;
          current_import_version: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          riwaya_id: string;
          slug: string;
          name_ar: string;
          name_en?: string;
          publisher_source: string;
          license_text?: string;
          layout_source: string;
          pages_count: number;
          lines_per_page?: number;
          expected_surah_count?: number;
          expected_ayah_count: number;
          per_surah_ayah_counts?: Json;
          script_font_asset?: string;
          font_storage_path?: string | null;
          font_license_text?: string;
          sample_verified_note?: string | null;
          is_default?: boolean;
          display_order?: number;
          cache_version?: number;
          status?: "draft" | "verified" | "published";
          verified_by?: string | null;
          verified_at?: string | null;
          manifest_checksum?: string | null;
          current_import_version?: number;
          created_by?: string | null;
        };
        Update: {
          riwaya_id?: string;
          slug?: string;
          name_ar?: string;
          name_en?: string;
          publisher_source?: string;
          license_text?: string;
          layout_source?: string;
          pages_count?: number;
          lines_per_page?: number;
          expected_surah_count?: number;
          expected_ayah_count?: number;
          per_surah_ayah_counts?: Json;
          script_font_asset?: string;
          font_storage_path?: string | null;
          font_license_text?: string;
          sample_verified_note?: string | null;
          is_default?: boolean;
          display_order?: number;
          cache_version?: number;
          status?: "draft" | "verified" | "published";
          verified_by?: string | null;
          verified_at?: string | null;
          manifest_checksum?: string | null;
          current_import_version?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      mushaf_edition_imports: {
        Row: {
          id: string;
          edition_id: string;
          version_number: number;
          ayah_count: number;
          manifest_checksum: string;
          manifest_payload: Json;
          notes_ar: string | null;
          imported_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          edition_id: string;
          version_number: number;
          ayah_count: number;
          manifest_checksum: string;
          manifest_payload: Json;
          notes_ar?: string | null;
          imported_by?: string | null;
        };
        Update: {
          notes_ar?: string | null;
        };
        Relationships: [];
      };
      edition_ayahs: {
        Row: {
          id: number;
          edition_id: string;
          import_version: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          text_script: string;
          normalized_search: string;
          juz: number;
          page: number;
          words_meta: Json | null;
        };
        Insert: {
          edition_id: string;
          import_version?: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          text_script: string;
          normalized_search: string;
          juz?: number;
          page: number;
          words_meta?: Json | null;
        };
        Update: {
          text_script?: string;
          normalized_search?: string;
          juz?: number;
          page?: number;
          words_meta?: Json | null;
        };
        Relationships: [];
      };
      ayah_mappings: {
        Row: {
          id: number;
          edition_id: string;
          edition_surah: number;
          edition_ayah: number;
          hafs_ayah_id: number;
          hafs_verse_key: string;
          relation_type: "exact" | "split" | "merged";
        };
        Insert: {
          edition_id: string;
          edition_surah: number;
          edition_ayah: number;
          hafs_ayah_id: number;
          hafs_verse_key: string;
          relation_type?: "exact" | "split" | "merged";
        };
        Update: {
          relation_type?: "exact" | "split" | "merged";
        };
        Relationships: [];
      };
      quran_word_roots: {
        Row: {
          id: number;
          root_ar: string;
          lemma_ar: string | null;
          surah_number: number;
          ayah_number: number;
          word_position: number;
          source_license: string;
        };
        Insert: {
          root_ar: string;
          lemma_ar?: string | null;
          surah_number: number;
          ayah_number: number;
          word_position: number;
          source_license: string;
        };
        Update: {
          root_ar?: string;
          lemma_ar?: string | null;
        };
        Relationships: [];
      };
      user_search_history: {
        Row: {
          id: string;
          user_id: string;
          query_text: string;
          edition_slug: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          query_text: string;
          edition_slug?: string;
        };
        Update: {
          query_text?: string;
        };
        Relationships: [];
      };
      recitation_sets: {
        Row: {
          id: string;
          reciter_id: string;
          riwaya_id: string;
          edition_id: string | null;
          title_ar: string;
          style: "murattal" | "mujawwad" | "muallim";
          granularity: "ayah_files" | "surah_files";
          storage_provider: "supabase" | "r2" | "bunny" | "external_cdn";
          storage_prefix: string;
          rights_source_text: string;
          offline_allowed: boolean;
          display_order: number;
          cache_version: number;
          status: "draft" | "published" | "scheduled" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          reciter_id: string;
          riwaya_id: string;
          edition_id?: string | null;
          title_ar: string;
          style: "murattal" | "mujawwad" | "muallim";
          granularity: "ayah_files" | "surah_files";
          storage_provider?: "supabase" | "r2" | "bunny" | "external_cdn";
          storage_prefix: string;
          rights_source_text?: string;
          offline_allowed?: boolean;
          display_order?: number;
          cache_version?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          created_by?: string | null;
        };
        Update: {
          reciter_id?: string;
          riwaya_id?: string;
          edition_id?: string | null;
          title_ar?: string;
          style?: "murattal" | "mujawwad" | "muallim";
          granularity?: "ayah_files" | "surah_files";
          storage_provider?: "supabase" | "r2" | "bunny" | "external_cdn";
          storage_prefix?: string;
          rights_source_text?: string;
          offline_allowed?: boolean;
          display_order?: number;
          cache_version?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      recitation_files: {
        Row: {
          id: string;
          set_id: string;
          surah_number: number;
          ayah_number: number | null;
          storage_path: string;
          duration_ms: number | null;
          file_size_bytes: number | null;
          checksum_sha256: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          set_id: string;
          surah_number: number;
          ayah_number?: number | null;
          storage_path: string;
          duration_ms?: number | null;
          file_size_bytes?: number | null;
          checksum_sha256?: string | null;
          sort_order?: number;
        };
        Update: {
          storage_path?: string;
          duration_ms?: number | null;
          file_size_bytes?: number | null;
          checksum_sha256?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      recitation_timings: {
        Row: {
          id: string;
          file_id: string;
          ayah_number: number;
          start_ms: number;
          end_ms: number;
          word_segments: Json | null;
        };
        Insert: {
          id?: string;
          file_id: string;
          ayah_number: number;
          start_ms: number;
          end_ms: number;
          word_segments?: Json | null;
        };
        Update: {
          start_ms?: number;
          end_ms?: number;
          word_segments?: Json | null;
        };
        Relationships: [];
      };
      ayah_audio: {
        Row: {
          id: string;
          reciter_id: string;
          ayah_id: number;
          audio_url: string;
          duration_ms: number | null;
          segments: Json | null;
        };
        Insert: {
          id?: string;
          reciter_id: string;
          ayah_id: number;
          audio_url: string;
          duration_ms?: number | null;
          segments?: Json | null;
        };
        Update: {
          audio_url?: string;
          duration_ms?: number | null;
          segments?: Json | null;
        };
        Relationships: [];
      };
      tracks: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          subtitle_ar: string | null;
          description_ar: string | null;
          icon_name: string;
          accent_token: string;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          is_demo: boolean;
          requires_scholar_review: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          title_ar: string;
          subtitle_ar?: string | null;
          description_ar?: string | null;
          icon_name?: string;
          accent_token?: string;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          is_demo?: boolean;
          requires_scholar_review?: boolean;
          created_by?: string | null;
        };
        Update: {
          slug?: string;
          title_ar?: string;
          subtitle_ar?: string | null;
          description_ar?: string | null;
          icon_name?: string;
          accent_token?: string;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          is_demo?: boolean;
          requires_scholar_review?: boolean;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          track_id: string;
          teacher_id: string;
          slug: string;
          title_ar: string;
          subtitle_ar: string | null;
          description_html: string;
          level: "beginner" | "intermediate" | "advanced" | "all";
          price_cents: number;
          currency: string;
          is_free: boolean;
          thumbnail_media_id: string | null;
          promo_video_media_id: string | null;
          estimated_hours: number;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          published_at: string | null;
          is_featured: boolean;
          is_demo: boolean;
          seo_title_ar: string | null;
          seo_description_ar: string | null;
          video_open_mode: "embed" | "external" | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          track_id: string;
          teacher_id: string;
          slug: string;
          title_ar: string;
          subtitle_ar?: string | null;
          description_html?: string;
          level?: "beginner" | "intermediate" | "advanced" | "all";
          price_cents?: number;
          currency?: string;
          is_free?: boolean;
          thumbnail_media_id?: string | null;
          promo_video_media_id?: string | null;
          estimated_hours?: number;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          published_at?: string | null;
          is_featured?: boolean;
          is_demo?: boolean;
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          video_open_mode?: "embed" | "external" | null;
          created_by?: string | null;
        };
        Update: {
          track_id?: string;
          teacher_id?: string;
          slug?: string;
          title_ar?: string;
          subtitle_ar?: string | null;
          description_html?: string;
          level?: "beginner" | "intermediate" | "advanced" | "all";
          price_cents?: number;
          currency?: string;
          is_free?: boolean;
          thumbnail_media_id?: string | null;
          promo_video_media_id?: string | null;
          estimated_hours?: number;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          published_at?: string | null;
          is_featured?: boolean;
          is_demo?: boolean;
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          video_open_mode?: "embed" | "external" | null;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      modules: {
        Row: {
          id: string;
          course_id: string;
          title_ar: string;
          description_ar: string | null;
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          course_id: string;
          title_ar: string;
          description_ar?: string | null;
          sort_order?: number;
          created_by?: string | null;
        };
        Update: {
          course_id?: string;
          title_ar?: string;
          description_ar?: string | null;
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      lessons: {
        Row: {
          id: string;
          module_id: string;
          course_id: string;
          slug: string;
          title_ar: string;
          description_ar: string | null;
          lesson_type: "video" | "audio" | "article" | "quiz";
          content_html: string;
          ayah_refs: Json;
          video_media_id: string | null;
          external_video_url: string | null;
          external_audio_url: string | null;
          audio_media_id: string | null;
          duration_seconds: number;
          is_free_preview: boolean;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          module_id: string;
          course_id: string;
          slug: string;
          title_ar: string;
          description_ar?: string | null;
          lesson_type?: "video" | "audio" | "article" | "quiz";
          content_html?: string;
          ayah_refs?: Json;
          video_media_id?: string | null;
          external_video_url?: string | null;
          external_audio_url?: string | null;
          audio_media_id?: string | null;
          duration_seconds?: number;
          is_free_preview?: boolean;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          created_by?: string | null;
        };
        Update: {
          module_id?: string;
          course_id?: string;
          slug?: string;
          title_ar?: string;
          description_ar?: string | null;
          lesson_type?: "video" | "audio" | "article" | "quiz";
          content_html?: string;
          ayah_refs?: Json;
          video_media_id?: string | null;
          external_video_url?: string | null;
          external_audio_url?: string | null;
          audio_media_id?: string | null;
          duration_seconds?: number;
          is_free_preview?: boolean;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      lesson_resources: {
        Row: {
          id: string;
          lesson_id: string;
          title_ar: string;
          media_id: string | null;
          external_url: string | null;
          provider: string | null;
          resource_kind: string;
          sort_order: number;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          lesson_id: string;
          title_ar: string;
          media_id?: string | null;
          external_url?: string | null;
          provider?: string | null;
          resource_kind?: string;
          sort_order?: number;
        };
        Update: {
          title_ar?: string;
          media_id?: string | null;
          external_url?: string | null;
          provider?: string | null;
          resource_kind?: string;
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      enrollments: {
        Row: {
          id: string;
          user_id: string;
          course_id: string;
          order_id: string | null;
          source: "purchase" | "free" | "manual_grant";
          status: "active" | "revoked" | "expired";
          grant_reason: string | null;
          granted_by: string | null;
          enrolled_at: string;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_id: string;
          order_id?: string | null;
          source?: "purchase" | "free" | "manual_grant";
          status?: "active" | "revoked" | "expired";
          grant_reason?: string | null;
          granted_by?: string | null;
          expires_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          order_id?: string | null;
          source?: "purchase" | "free" | "manual_grant";
          status?: "active" | "revoked" | "expired";
          grant_reason?: string | null;
          granted_by?: string | null;
          expires_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      quizzes: {
        Row: {
          id: string;
          course_id: string;
          lesson_id: string | null;
          title_ar: string;
          description_ar: string | null;
          pass_percentage: number;
          max_attempts: number | null;
          time_limit_minutes: number | null;
          shuffle_questions: boolean;
          status: "draft" | "published" | "scheduled" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          course_id: string;
          lesson_id?: string | null;
          title_ar: string;
          description_ar?: string | null;
          pass_percentage?: number;
          max_attempts?: number | null;
          time_limit_minutes?: number | null;
          shuffle_questions?: boolean;
          status?: "draft" | "published" | "scheduled" | "archived";
          created_by?: string | null;
        };
        Update: {
          course_id?: string;
          lesson_id?: string | null;
          title_ar?: string;
          description_ar?: string | null;
          pass_percentage?: number;
          max_attempts?: number | null;
          time_limit_minutes?: number | null;
          shuffle_questions?: boolean;
          status?: "draft" | "published" | "scheduled" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      questions: {
        Row: {
          id: string;
          quiz_id: string;
          question_type:
            "mcq" | "true_false" | "ordering" | "fill_blank" | "audio";
          prompt_ar: string;
          ayah_ref: Json | null;
          audio_media_id: string | null;
          explanation_ar: string | null;
          points: number;
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          question_type?:
            "mcq" | "true_false" | "ordering" | "fill_blank" | "audio";
          prompt_ar: string;
          ayah_ref?: Json | null;
          audio_media_id?: string | null;
          explanation_ar?: string | null;
          points?: number;
          sort_order?: number;
          created_by?: string | null;
        };
        Update: {
          quiz_id?: string;
          question_type?:
            "mcq" | "true_false" | "ordering" | "fill_blank" | "audio";
          prompt_ar?: string;
          ayah_ref?: Json | null;
          audio_media_id?: string | null;
          explanation_ar?: string | null;
          points?: number;
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      options: {
        Row: {
          id: string;
          question_id: string;
          label_ar: string;
          is_correct: boolean;
          correct_order: number | null;
          blank_answer: string | null;
          sort_order: number;
        };
        Insert: {
          id?: string;
          question_id: string;
          label_ar: string;
          is_correct?: boolean;
          correct_order?: number | null;
          blank_answer?: string | null;
          sort_order?: number;
        };
        Update: {
          label_ar?: string;
          is_correct?: boolean;
          correct_order?: number | null;
          blank_answer?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      attempts: {
        Row: {
          id: string;
          quiz_id: string;
          user_id: string;
          answers: Json;
          score_percentage: number;
          passed: boolean;
          started_at: string;
          submitted_at: string | null;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          user_id: string;
          answers?: Json;
          score_percentage?: number;
          passed?: boolean;
          started_at?: string;
          submitted_at?: string | null;
        };
        Update: {
          answers?: Json;
          score_percentage?: number;
          passed?: boolean;
          submitted_at?: string | null;
        };
        Relationships: [];
      };
      progress: {
        Row: {
          id: string;
          user_id: string;
          course_id: string;
          lesson_id: string;
          watched_seconds: number;
          completed: boolean;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_id: string;
          lesson_id: string;
          watched_seconds?: number;
          completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          watched_seconds?: number;
          completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookmarks: {
        Row: {
          id: string;
          user_id: string;
          target_type: "ayah" | "mushaf_page" | "lesson" | "course";
          lesson_id: string | null;
          course_id: string | null;
          surah_number: number | null;
          ayah_number: number | null;
          mushaf_page: number | null;
          label_ar: string | null;
          color: "gold" | "emerald" | "ruby" | "sapphire" | "amber";
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          target_type: "ayah" | "mushaf_page" | "lesson" | "course";
          lesson_id?: string | null;
          course_id?: string | null;
          surah_number?: number | null;
          ayah_number?: number | null;
          mushaf_page?: number | null;
          label_ar?: string | null;
          color?: "gold" | "emerald" | "ruby" | "sapphire" | "amber";
          created_at?: string;
        };
        Update: {
          label_ar?: string | null;
          color?: "gold" | "emerald" | "ruby" | "sapphire" | "amber";
        };
        Relationships: [];
      };
      notes: {
        Row: {
          id: string;
          user_id: string;
          lesson_id: string | null;
          ayah_id: number | null;
          body_text: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          lesson_id?: string | null;
          ayah_id?: number | null;
          body_text: string;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          body_text?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      certificates: {
        Row: {
          id: string;
          verification_code: string;
          user_id: string;
          course_id: string;
          student_name_snapshot: string;
          hide_student_name: boolean;
          course_title_snapshot: string;
          issued_at: string;
          pdf_media_id: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          verification_code: string;
          user_id: string;
          course_id: string;
          student_name_snapshot: string;
          hide_student_name?: boolean;
          course_title_snapshot: string;
          issued_at?: string;
          pdf_media_id?: string | null;
          revoked_at?: string | null;
        };
        Update: {
          revoked_at?: string | null;
          pdf_media_id?: string | null;
          hide_student_name?: boolean;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: string;
          actor_id: string | null;
          impersonator_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          before_data: Json | null;
          after_data: Json | null;
          ip_hash: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          impersonator_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          before_data?: Json | null;
          after_data?: Json | null;
          ip_hash?: string | null;
          user_agent?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      pages_content: {
        Row: {
          id: string;
          page_key: string;
          section_key: string;
          content: Json;
          seo_title_ar: string | null;
          seo_description_ar: string | null;
          og_image_media_id: string | null;
          status: "draft" | "published" | "scheduled" | "archived";
          sort_order: number;
          is_hidden: boolean;
          published_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          page_key: string;
          section_key?: string;
          content?: Json;
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          og_image_media_id?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          is_hidden?: boolean;
          published_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          page_key?: string;
          section_key?: string;
          content?: Json;
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          og_image_media_id?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          sort_order?: number;
          is_hidden?: boolean;
          published_at?: string | null;
          created_by?: string | null;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      pages_content_versions: {
        Row: {
          id: string;
          page_content_id: string;
          page_key: string;
          section_key: string;
          version_number: number;
          content: Json;
          seo_title_ar: string | null;
          seo_description_ar: string | null;
          note_ar: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          page_content_id: string;
          page_key: string;
          section_key?: string;
          version_number: number;
          content?: Json;
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          note_ar?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      posts: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          excerpt_ar: string | null;
          body_html: string;
          ayah_refs: Json;
          cover_media_id: string | null;
          author_id: string | null;
          category: string;
          tags: string[];
          seo_title_ar: string | null;
          seo_description_ar: string | null;
          status: "draft" | "published" | "scheduled" | "archived";
          published_at: string | null;
          is_demo: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          title_ar: string;
          excerpt_ar?: string | null;
          body_html?: string;
          ayah_refs?: Json;
          cover_media_id?: string | null;
          author_id?: string | null;
          category?: string;
          tags?: string[];
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          published_at?: string | null;
          is_demo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          title_ar?: string;
          excerpt_ar?: string | null;
          body_html?: string;
          ayah_refs?: Json;
          cover_media_id?: string | null;
          author_id?: string | null;
          category?: string;
          tags?: string[];
          seo_title_ar?: string | null;
          seo_description_ar?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          published_at?: string | null;
          is_demo?: boolean;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      faqs: {
        Row: {
          id: string;
          question_ar: string;
          answer_ar: string;
          category: string;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          is_demo: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          question_ar: string;
          answer_ar: string;
          category?: string;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          is_demo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          question_ar?: string;
          answer_ar?: string;
          category?: string;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          is_demo?: boolean;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          id: string;
          author_name_ar: string;
          author_role_ar: string | null;
          quote_ar: string;
          rating: number;
          avatar_media_id: string | null;
          course_id: string | null;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          approval_status: "pending" | "approved" | "rejected";
          is_demo: boolean;
          user_id: string | null;
          is_opt_in: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          author_name_ar: string;
          author_role_ar?: string | null;
          quote_ar: string;
          rating?: number;
          avatar_media_id?: string | null;
          course_id?: string | null;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          approval_status?: "pending" | "approved" | "rejected";
          is_demo?: boolean;
          user_id?: string | null;
          is_opt_in?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          author_name_ar?: string;
          author_role_ar?: string | null;
          quote_ar?: string;
          rating?: number;
          avatar_media_id?: string | null;
          course_id?: string | null;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          approval_status?: "pending" | "approved" | "rejected";
          is_demo?: boolean;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      live_sessions: {
        Row: {
          id: string;
          course_id: string | null;
          teacher_id: string;
          title_ar: string;
          description_ar: string | null;
          starts_at: string;
          ends_at: string;
          max_capacity: number | null;
          meeting_provider: string;
          meeting_url: string | null;
          recording_media_id: string | null;
          recording_url: string | null;
          is_public_preview: boolean;
          status: "scheduled" | "live" | "completed" | "cancelled";
          is_demo: boolean;
          teacher_session_notes: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          course_id?: string | null;
          teacher_id: string;
          title_ar: string;
          description_ar?: string | null;
          starts_at: string;
          ends_at: string;
          max_capacity?: number | null;
          meeting_provider?: string;
          meeting_url?: string | null;
          recording_media_id?: string | null;
          recording_url?: string | null;
          is_public_preview?: boolean;
          status?: "scheduled" | "live" | "completed" | "cancelled";
          is_demo?: boolean;
          teacher_session_notes?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          course_id?: string | null;
          teacher_id?: string;
          title_ar?: string;
          description_ar?: string | null;
          starts_at?: string;
          ends_at?: string;
          max_capacity?: number | null;
          meeting_provider?: string;
          meeting_url?: string | null;
          recording_media_id?: string | null;
          recording_url?: string | null;
          is_public_preview?: boolean;
          status?: "scheduled" | "live" | "completed" | "cancelled";
          is_demo?: boolean;
          teacher_session_notes?: string | null;
          updated_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      bookings: {
        Row: {
          id: string;
          session_id: string;
          user_id: string;
          status: "confirmed" | "cancelled" | "attended";
          reminded_at: string | null;
          attendance_status: "pending" | "present" | "absent" | "excused";
          attendance_notes: string | null;
          attendance_marked_by: string | null;
          attendance_marked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          user_id: string;
          status?: "confirmed" | "cancelled" | "attended";
          reminded_at?: string | null;
          attendance_status?: "pending" | "present" | "absent" | "excused";
          attendance_notes?: string | null;
          attendance_marked_by?: string | null;
          attendance_marked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: "confirmed" | "cancelled" | "attended";
          reminded_at?: string | null;
          attendance_status?: "pending" | "present" | "absent" | "excused";
          attendance_notes?: string | null;
          attendance_marked_by?: string | null;
          attendance_marked_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      pricing_plans: {
        Row: {
          id: string;
          slug: string;
          name_ar: string;
          description_ar: string | null;
          price_cents: number;
          currency: string;
          billing_period: "one_time" | "monthly" | "yearly";
          features: Json;
          included_course_ids: string[];
          is_highlighted: boolean;
          sort_order: number;
          status: "draft" | "published" | "scheduled" | "archived";
          is_demo: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          name_ar: string;
          description_ar?: string | null;
          price_cents?: number;
          currency?: string;
          billing_period?: "one_time" | "monthly" | "yearly";
          features?: Json;
          included_course_ids?: string[];
          is_highlighted?: boolean;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          is_demo?: boolean;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          name_ar?: string;
          description_ar?: string | null;
          price_cents?: number;
          currency?: string;
          billing_period?: "one_time" | "monthly" | "yearly";
          features?: Json;
          included_course_ids?: string[];
          is_highlighted?: boolean;
          sort_order?: number;
          status?: "draft" | "published" | "scheduled" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      coupons: {
        Row: {
          id: string;
          code: string;
          discount_type: "percent" | "fixed";
          discount_value: number;
          max_uses: number | null;
          used_count: number;
          valid_from: string | null;
          valid_until: string | null;
          course_id: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          code: string;
          discount_type?: "percent" | "fixed";
          discount_value: number;
          max_uses?: number | null;
          used_count?: number;
          valid_from?: string | null;
          valid_until?: string | null;
          course_id?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          code?: string;
          discount_type?: "percent" | "fixed";
          discount_value?: number;
          max_uses?: number | null;
          used_count?: number;
          valid_from?: string | null;
          valid_until?: string | null;
          course_id?: string | null;
          is_active?: boolean;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          order_number: string;
          user_id: string;
          course_id: string | null;
          plan_id: string | null;
          coupon_id: string | null;
          payment_method_id: string | null;
          payment_provider:
            "paymob" | "stripe" | "free" | "manual" | "mock" | null;
          idempotency_key: string | null;
          subtotal_cents: number;
          discount_cents: number;
          total_cents: number;
          refunded_cents: number;
          currency: string;
          status:
            | "created"
            | "pending"
            | "pending_review"
            | "paid"
            | "failed"
            | "refunded"
            | "partially_refunded"
            | "cancelled";
          refund_reason: string | null;
          refunded_at: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          review_note: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_number: string;
          user_id: string;
          course_id?: string | null;
          plan_id?: string | null;
          coupon_id?: string | null;
          payment_method_id?: string | null;
          payment_provider?:
            "paymob" | "stripe" | "free" | "manual" | "mock" | null;
          idempotency_key?: string | null;
          subtotal_cents?: number;
          discount_cents?: number;
          total_cents?: number;
          refunded_cents?: number;
          currency?: string;
          status?:
            | "created"
            | "pending"
            | "pending_review"
            | "paid"
            | "failed"
            | "refunded"
            | "partially_refunded"
            | "cancelled";
          refund_reason?: string | null;
          refunded_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          payment_method_id?: string | null;
          payment_provider?:
            "paymob" | "stripe" | "free" | "manual" | "mock" | null;
          status?:
            | "created"
            | "pending"
            | "pending_review"
            | "paid"
            | "failed"
            | "refunded"
            | "partially_refunded"
            | "cancelled";
          refunded_cents?: number;
          refund_reason?: string | null;
          refunded_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
          deleted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          order_id: string;
          provider: "paymob" | "stripe" | "free" | "manual" | "mock";
          provider_order_id: string | null;
          provider_payment_id: string | null;
          idempotency_key: string;
          amount_cents: number;
          refunded_cents: number;
          currency: string;
          status:
            | "initiated"
            | "pending_review"
            | "succeeded"
            | "failed"
            | "refunded"
            | "partially_refunded";
          raw_webhook_payload: Json | null;
          provider_metadata: Json;
          refunded_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          provider: "paymob" | "stripe" | "free" | "manual" | "mock";
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          idempotency_key: string;
          amount_cents: number;
          refunded_cents?: number;
          currency?: string;
          status?:
            | "initiated"
            | "pending_review"
            | "succeeded"
            | "failed"
            | "refunded"
            | "partially_refunded";
          raw_webhook_payload?: Json | null;
          provider_metadata?: Json;
          refunded_at?: string | null;
        };
        Update: {
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          status?:
            | "initiated"
            | "pending_review"
            | "succeeded"
            | "failed"
            | "refunded"
            | "partially_refunded";
          refunded_cents?: number;
          raw_webhook_payload?: Json | null;
          provider_metadata?: Json;
          refunded_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_methods: {
        Row: {
          id: string;
          code: string;
          provider: "paymob" | "stripe" | "free" | "manual" | "mock";
          name_ar: string;
          name_en: string;
          instructions_ar: string;
          account_identifier: string | null;
          currency: string;
          requires_receipt: boolean;
          is_enabled: boolean;
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          code: string;
          provider?: "paymob" | "stripe" | "free" | "manual" | "mock";
          name_ar: string;
          name_en: string;
          instructions_ar?: string;
          account_identifier?: string | null;
          currency?: string;
          requires_receipt?: boolean;
          is_enabled?: boolean;
          sort_order?: number;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          code?: string;
          provider?: "paymob" | "stripe" | "free" | "manual" | "mock";
          name_ar?: string;
          name_en?: string;
          instructions_ar?: string;
          account_identifier?: string | null;
          currency?: string;
          requires_receipt?: boolean;
          is_enabled?: boolean;
          sort_order?: number;
          deleted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      manual_payment_receipts: {
        Row: {
          id: string;
          order_id: string;
          payment_id: string | null;
          user_id: string;
          payment_method_id: string | null;
          bucket: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          sender_reference: string | null;
          upload_status: "pending" | "ready" | "failed";
          review_status: "pending_review" | "approved" | "rejected";
          review_reason: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          payment_id?: string | null;
          user_id: string;
          payment_method_id?: string | null;
          bucket?: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          sender_reference?: string | null;
          upload_status?: "pending" | "ready" | "failed";
          review_status?: "pending_review" | "approved" | "rejected";
          review_reason?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
        };
        Update: {
          sender_reference?: string | null;
          size_bytes?: number;
          upload_status?: "pending" | "ready" | "failed";
          review_status?: "pending_review" | "approved" | "rejected";
          review_reason?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      webhook_events: {
        Row: {
          id: string;
          provider: "paymob" | "stripe" | "free" | "manual" | "mock";
          event_id: string;
          payload_hash: string;
          processed_at: string;
        };
        Insert: {
          id?: string;
          provider: "paymob" | "stripe" | "free" | "manual" | "mock";
          event_id: string;
          payload_hash: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      contact_messages: {
        Row: {
          id: string;
          name: string;
          email: string;
          phone: string | null;
          subject: string;
          message: string;
          status: "new" | "in_progress" | "resolved" | "archived";
          reply_status: "pending" | "replied" | "closed";
          replied_at: string | null;
          replied_by: string | null;
          assigned_to: string | null;
          admin_notes: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          email: string;
          phone?: string | null;
          subject: string;
          message: string;
          status?: "new" | "in_progress" | "resolved" | "archived";
          reply_status?: "pending" | "replied" | "closed";
          replied_at?: string | null;
          replied_by?: string | null;
          assigned_to?: string | null;
          admin_notes?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          status?: "new" | "in_progress" | "resolved" | "archived";
          reply_status?: "pending" | "replied" | "closed";
          replied_at?: string | null;
          replied_by?: string | null;
          assigned_to?: string | null;
          admin_notes?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          title_ar: string;
          body_ar: string;
          action_url: string | null;
          category: string;
          is_read: boolean;
          read_at: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          title_ar: string;
          body_ar: string;
          action_url?: string | null;
          category?: string;
          is_read?: boolean;
          read_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          is_read?: boolean;
          read_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      announcements: {
        Row: {
          id: string;
          title_ar: string;
          body_ar: string;
          target_role_id: string | null;
          course_id: string | null;
          halaqa_id: string | null;
          is_banner: boolean;
          starts_at: string | null;
          ends_at: string | null;
          status: "draft" | "published" | "scheduled" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          title_ar: string;
          body_ar: string;
          target_role_id?: string | null;
          course_id?: string | null;
          halaqa_id?: string | null;
          is_banner?: boolean;
          starts_at?: string | null;
          ends_at?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          title_ar?: string;
          body_ar?: string;
          target_role_id?: string | null;
          course_id?: string | null;
          halaqa_id?: string | null;
          is_banner?: boolean;
          starts_at?: string | null;
          ends_at?: string | null;
          status?: "draft" | "published" | "scheduled" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      email_templates: {
        Row: {
          id: string;
          template_key: string;
          subject_ar: string;
          body_html: string;
          variables: string[];
          description_ar: string | null;
          created_by: string | null;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          template_key: string;
          subject_ar: string;
          body_html: string;
          variables?: string[];
          description_ar?: string | null;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          template_key?: string;
          subject_ar?: string;
          body_html?: string;
          variables?: string[];
          description_ar?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      email_template_versions: {
        Row: {
          id: string;
          template_id: string;
          template_key: string;
          version_number: number;
          subject_ar: string;
          body_html: string;
          variables: string[];
          note_ar: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          template_id: string;
          template_key: string;
          version_number: number;
          subject_ar: string;
          body_html: string;
          variables?: string[];
          note_ar?: string | null;
          created_by?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      learning_daily_stats: {
        Row: {
          id: string;
          user_id: string;
          activity_date: string;
          seconds_studied: number;
          lessons_completed: number;
          quizzes_submitted: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          activity_date?: string;
          seconds_studied?: number;
          lessons_completed?: number;
          quizzes_submitted?: number;
          updated_at?: string;
        };
        Update: {
          seconds_studied?: number;
          lessons_completed?: number;
          quizzes_submitted?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      account_deletion_requests: {
        Row: {
          id: string;
          user_id: string;
          reason: string;
          retention_acknowledged: boolean;
          status: "pending" | "approved" | "rejected" | "cancelled";
          reviewed_by: string | null;
          reviewed_at: string | null;
          admin_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          reason?: string;
          retention_acknowledged?: boolean;
          status?: "pending" | "approved" | "rejected" | "cancelled";
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          admin_notes?: string | null;
        };
        Update: {
          reason?: string;
          retention_acknowledged?: boolean;
          status?: "pending" | "approved" | "rejected" | "cancelled";
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          admin_notes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      guardian_consents: {
        Row: {
          id: string;
          student_id: string;
          guardian_name: string;
          guardian_relation: string;
          guardian_contact: string;
          consent_text_version: string;
          consent_text_snapshot: string;
          retention_days_reviewed_snapshot: number;
          retention_days_unreviewed_snapshot: number;
          recorded_by_user_id: string;
          recorded_at: string;
          status:
            "pending" | "approved" | "rejected" | "withdrawn" | "superseded";
          approved_by: string | null;
          approved_at: string | null;
          admin_notes: string | null;
          withdrawn_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          student_id: string;
          guardian_name: string;
          guardian_relation: string;
          guardian_contact: string;
          consent_text_version: string;
          consent_text_snapshot: string;
          retention_days_reviewed_snapshot?: number;
          retention_days_unreviewed_snapshot?: number;
          recorded_by_user_id: string;
          recorded_at?: string;
          status?:
            "pending" | "approved" | "rejected" | "withdrawn" | "superseded";
          approved_by?: string | null;
          approved_at?: string | null;
          admin_notes?: string | null;
          withdrawn_at?: string | null;
        };
        Update: {
          guardian_name?: string;
          guardian_relation?: string;
          guardian_contact?: string;
          consent_text_version?: string;
          consent_text_snapshot?: string;
          retention_days_reviewed_snapshot?: number;
          retention_days_unreviewed_snapshot?: number;
          status?:
            "pending" | "approved" | "rejected" | "withdrawn" | "superseded";
          approved_by?: string | null;
          approved_at?: string | null;
          admin_notes?: string | null;
          withdrawn_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      teacher_student_assignments: {
        Row: {
          id: string;
          teacher_id: string;
          student_id: string;
          status: "active" | "ended";
          assigned_by: string | null;
          assigned_at: string;
          ended_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          teacher_id: string;
          student_id: string;
          status?: "active" | "ended";
          assigned_by?: string | null;
          assigned_at?: string;
          ended_at?: string | null;
          notes?: string | null;
        };
        Update: {
          status?: "active" | "ended";
          ended_at?: string | null;
          notes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      hifz_assignments: {
        Row: {
          id: string;
          student_id: string;
          teacher_id: string;
          course_id: string | null;
          assignment_type: "hifz" | "murajaah";
          from_surah: number;
          from_ayah: number;
          to_surah: number;
          to_ayah: number;
          due_date: string | null;
          next_review_date: string | null;
          status: "assigned" | "submitted" | "approved" | "needs_revision";
          teacher_notes: string | null;
          consecutive_excellent: number;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          student_id: string;
          teacher_id: string;
          course_id?: string | null;
          assignment_type?: "hifz" | "murajaah";
          from_surah: number;
          from_ayah: number;
          to_surah: number;
          to_ayah: number;
          due_date?: string | null;
          next_review_date?: string | null;
          status?: "assigned" | "submitted" | "approved" | "needs_revision";
          teacher_notes?: string | null;
          consecutive_excellent?: number;
          completed_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          course_id?: string | null;
          assignment_type?: "hifz" | "murajaah";
          from_surah?: number;
          from_ayah?: number;
          to_surah?: number;
          to_ayah?: number;
          due_date?: string | null;
          next_review_date?: string | null;
          status?: "assigned" | "submitted" | "approved" | "needs_revision";
          teacher_notes?: string | null;
          consecutive_excellent?: number;
          completed_at?: string | null;
          deleted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      recitation_submissions: {
        Row: {
          id: string;
          assignment_id: string | null;
          student_id: string;
          teacher_id: string;
          surah_number: number;
          from_ayah: number;
          to_ayah: number;
          audio_media_id: string | null;
          student_notes: string | null;
          teacher_feedback: string | null;
          rating: number | null;
          grade: "excellent" | "very_good" | "needs_review" | "repeat" | null;
          duration_seconds: number;
          size_bytes: number;
          mime_type: string | null;
          audio_deleted_at: string | null;
          teacher_feedback_notes: Json;
          status: "pending" | "reviewed" | "approved" | "retry";
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          assignment_id?: string | null;
          student_id: string;
          teacher_id: string;
          surah_number: number;
          from_ayah: number;
          to_ayah: number;
          audio_media_id?: string | null;
          student_notes?: string | null;
          teacher_feedback?: string | null;
          rating?: number | null;
          grade?: "excellent" | "very_good" | "needs_review" | "repeat" | null;
          duration_seconds?: number;
          size_bytes?: number;
          mime_type?: string | null;
          audio_deleted_at?: string | null;
          teacher_feedback_notes?: Json;
          status?: "pending" | "reviewed" | "approved" | "retry";
          reviewed_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          audio_media_id?: string | null;
          student_notes?: string | null;
          teacher_feedback?: string | null;
          rating?: number | null;
          grade?: "excellent" | "very_good" | "needs_review" | "repeat" | null;
          audio_deleted_at?: string | null;
          teacher_feedback_notes?: Json;
          status?: "pending" | "reviewed" | "approved" | "retry";
          reviewed_at?: string | null;
          deleted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      khatma_plans: {
        Row: {
          id: string;
          user_id: string;
          title_ar: string;
          target_days: number;
          start_page: number;
          current_page: number;
          status: "active" | "paused" | "completed";
          started_at: string;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title_ar: string;
          target_days: number;
          start_page?: number;
          current_page?: number;
          status?: "active" | "paused" | "completed";
          started_at?: string;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title_ar?: string;
          target_days?: number;
          start_page?: number;
          current_page?: number;
          status?: "active" | "paused" | "completed";
          completed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      tafsir_sources: {
        Row: {
          id: string;
          book_id: number | null;
          kind:
            "tafsir" | "irab" | "asbab" | "gharib" | "meanings" | "benefits";
          title_ar: string;
          author_ar: string;
          era_ar: string | null;
          publisher_ar: string;
          edition_text: string;
          version_text: string;
          license_text: string;
          attribution_ar: string;
          source_url: string;
          permission_status:
            "cleared" | "published_owner_decision_pending" | "pending_review";
          rights_status:
            | "cleared"
            | "owner_decision_permission_pending"
            | "unknown"
            | "restricted";
          cache_version: number;
          chunks_base_path: string | null;
          ayah_coverage_count: number;
          total_gzip_bytes: number;
          sort_order: number;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          book_id?: number | null;
          kind:
            "tafsir" | "irab" | "asbab" | "gharib" | "meanings" | "benefits";
          title_ar: string;
          author_ar: string;
          era_ar?: string | null;
          publisher_ar?: string;
          edition_text?: string;
          version_text?: string;
          license_text: string;
          attribution_ar: string;
          source_url: string;
          permission_status?:
            "cleared" | "published_owner_decision_pending" | "pending_review";
          rights_status?:
            | "cleared"
            | "owner_decision_permission_pending"
            | "unknown"
            | "restricted";
          cache_version?: number;
          chunks_base_path?: string | null;
          ayah_coverage_count?: number;
          total_gzip_bytes?: number;
          sort_order?: number;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          is_published?: boolean;
          updated_at?: string;
          permission_status?:
            "cleared" | "published_owner_decision_pending" | "pending_review";
          rights_status?:
            | "cleared"
            | "owner_decision_permission_pending"
            | "unknown"
            | "restricted";
          cache_version?: number;
          chunks_base_path?: string | null;
          ayah_coverage_count?: number;
          total_gzip_bytes?: number;
          sort_order?: number;
        };
        Relationships: [];
      };
      ayah_study_entries: {
        Row: {
          id: number;
          source_id: string;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          body_text: string;
          search_text: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          source_id: string;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          body_text: string;
          search_text: string;
          created_at?: string;
        };
        Update: {
          body_text?: string;
          search_text?: string;
        };
        Relationships: [];
      };
      ayah_morphology_words: {
        Row: {
          id: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          word_number: number;
          db_word_index: number;
          word_text: string;
          normalized_word: string;
          translation_en: string | null;
          phonetic: string | null;
          root_ar: string | null;
          root_normalized: string | null;
          lemma_ar: string | null;
          pos_summary_ar: string | null;
          segments_json: Json;
        };
        Insert: {
          id?: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          word_number: number;
          db_word_index: number;
          word_text: string;
          normalized_word: string;
          translation_en?: string | null;
          phonetic?: string | null;
          root_ar?: string | null;
          root_normalized?: string | null;
          lemma_ar?: string | null;
          pos_summary_ar?: string | null;
          segments_json?: Json;
        };
        Update: {
          db_word_index?: number;
          word_text?: string;
        };
        Relationships: [];
      };
      ayah_qiraat_differences: {
        Row: {
          id: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          ayah_word: string;
          qiraa_text: string;
          readers_json: Json;
          sort_order: number;
        };
        Insert: {
          id?: number;
          surah_number: number;
          ayah_number: number;
          verse_key: string;
          ayah_word: string;
          qiraa_text: string;
          readers_json?: Json;
          sort_order?: number;
        };
        Update: {
          qiraa_text?: string;
        };
        Relationships: [];
      };
      surah_info: {
        Row: {
          surah_number: number;
          revelation_order: number | null;
          revelation_place_ar: string;
          words_count: number | null;
          introduction_ar: string;
          themes_ar: string;
          grace_ar: string;
          attribution_ar: string;
          updated_at: string;
        };
        Insert: {
          surah_number: number;
          revelation_order?: number | null;
          revelation_place_ar: string;
          words_count?: number | null;
          introduction_ar?: string;
          themes_ar?: string;
          grace_ar?: string;
          attribution_ar?: string;
          updated_at?: string;
        };
        Update: {
          introduction_ar?: string;
          themes_ar?: string;
          grace_ar?: string;
        };
        Relationships: [];
      };
      email_logs: {
        Row: {
          id: string;
          user_id: string | null;
          recipient_email: string;
          template_key: string;
          subject_ar: string;
          status: "sent" | "skipped" | "failed";
          error_message: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          recipient_email: string;
          template_key: string;
          subject_ar: string;
          status: "sent" | "skipped" | "failed";
          error_message?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          status?: "sent" | "skipped" | "failed";
          error_message?: string | null;
        };
        Relationships: [];
      };
      course_reviews: {
        Row: {
          id: string;
          course_id: string;
          user_id: string;
          rating: number;
          comment_ar: string;
          status: "pending" | "approved" | "rejected";
          moderated_by: string | null;
          moderated_at: string | null;
          moderation_note: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          user_id: string;
          rating: number;
          comment_ar: string;
          status?: "pending" | "approved" | "rejected";
          moderated_by?: string | null;
          moderated_at?: string | null;
          moderation_note?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          rating?: number;
          comment_ar?: string;
          status?: "pending" | "approved" | "rejected";
          moderated_by?: string | null;
          moderated_at?: string | null;
          moderation_note?: string | null;
          deleted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      error_events: {
        Row: {
          id: string;
          source: "server" | "client";
          route_path: string;
          error_digest: string | null;
          error_name: string;
          error_message: string;
          severity: "warn" | "error" | "fatal";
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          source: "server" | "client";
          route_path: string;
          error_digest?: string | null;
          error_name: string;
          error_message: string;
          severity?: "warn" | "error" | "fatal";
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          severity?: "warn" | "error" | "fatal";
          metadata?: Json;
        };
        Relationships: [];
      };
      mushaf_layout_lines: {
        Row: {
          edition_slug: string;
          page_number: number;
          line_number: number;
          line_type: "surah_name" | "basmallah" | "ayah";
          is_centered: boolean;
          surah_number: number | null;
          first_word_id: number | null;
          last_word_id: number | null;
        };
        Insert: {
          edition_slug?: string;
          page_number: number;
          line_number: number;
          line_type: "surah_name" | "basmallah" | "ayah";
          is_centered?: boolean;
          surah_number?: number | null;
          first_word_id?: number | null;
          last_word_id?: number | null;
        };
        Update: {
          line_type?: "surah_name" | "basmallah" | "ayah";
          is_centered?: boolean;
          surah_number?: number | null;
          first_word_id?: number | null;
          last_word_id?: number | null;
        };
        Relationships: [];
      };
      broken_link_checks: {
        Row: {
          id: string;
          source_table: string;
          source_id: string;
          source_title_ar: string;
          field_name: string;
          url: string;
          provider: string | null;
          http_status: number | null;
          ok: boolean;
          error_message: string | null;
          checked_at: string;
        };
        Insert: {
          id?: string;
          source_table: string;
          source_id: string;
          source_title_ar: string;
          field_name: string;
          url: string;
          provider?: string | null;
          http_status?: number | null;
          ok?: boolean;
          error_message?: string | null;
          checked_at?: string;
        };
        Update: {
          http_status?: number | null;
          ok?: boolean;
          error_message?: string | null;
          checked_at?: string;
        };
        Relationships: [];
      };
      admission_applications: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          birth_year: number | null;
          is_minor: boolean;
          guardian_name: string | null;
          guardian_phone: string | null;
          guardian_consent: boolean;
          desired_track_slug: string | null;
          level: "beginner" | "intermediate" | "advanced";
          notes: string | null;
          placement_test_url: string | null;
          placement_test_at: string | null;
          status:
            "pending" | "interview" | "accepted" | "rejected" | "converted";
          review_notes: string | null;
          reviewed_by: string | null;
          converted_user_id: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          full_name: string;
          email: string;
          phone?: string | null;
          birth_year?: number | null;
          is_minor?: boolean;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          guardian_consent?: boolean;
          desired_track_slug?: string | null;
          level?: "beginner" | "intermediate" | "advanced";
          notes?: string | null;
          placement_test_url?: string | null;
          placement_test_at?: string | null;
          status?:
            "pending" | "interview" | "accepted" | "rejected" | "converted";
          review_notes?: string | null;
          reviewed_by?: string | null;
          converted_user_id?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          status?:
            "pending" | "interview" | "accepted" | "rejected" | "converted";
          review_notes?: string | null;
          placement_test_url?: string | null;
          placement_test_at?: string | null;
          reviewed_by?: string | null;
          converted_user_id?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      halaqat: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          description_ar: string | null;
          teacher_id: string | null;
          capacity: number;
          schedule_ar: string | null;
          timezone: string;
          days_of_week: number[];
          start_time_local: string | null;
          duration_minutes: number;
          meeting_url: string | null;
          group_url: string | null;
          status: "draft" | "published" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          title_ar: string;
          description_ar?: string | null;
          teacher_id?: string | null;
          capacity?: number;
          schedule_ar?: string | null;
          timezone?: string;
          days_of_week?: number[];
          start_time_local?: string | null;
          duration_minutes?: number;
          meeting_url?: string | null;
          group_url?: string | null;
          status?: "draft" | "published" | "archived";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          title_ar?: string;
          description_ar?: string | null;
          teacher_id?: string | null;
          capacity?: number;
          schedule_ar?: string | null;
          timezone?: string;
          days_of_week?: number[];
          start_time_local?: string | null;
          duration_minutes?: number;
          meeting_url?: string | null;
          group_url?: string | null;
          status?: "draft" | "published" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      halaqa_members: {
        Row: {
          id: string;
          halaqa_id: string;
          user_id: string;
          status: "active" | "paused" | "left";
          joined_at: string;
        };
        Insert: {
          id?: string;
          halaqa_id: string;
          user_id: string;
          status?: "active" | "paused" | "left";
          joined_at?: string;
        };
        Update: {
          status?: "active" | "paused" | "left";
        };
        Relationships: [];
      };
      halaqa_attendance: {
        Row: {
          id: string;
          halaqa_id: string;
          session_date: string;
          user_id: string;
          status: "present" | "absent" | "excused" | "late";
          note: string | null;
          recorded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          halaqa_id: string;
          session_date: string;
          user_id: string;
          status: "present" | "absent" | "excused" | "late";
          note?: string | null;
          recorded_by?: string | null;
        };
        Update: {
          status?: "present" | "absent" | "excused" | "late";
          note?: string | null;
          recorded_by?: string | null;
        };
        Relationships: [];
      };
      assignments: {
        Row: {
          id: string;
          title_ar: string;
          description_ar: string | null;
          course_id: string | null;
          halaqa_id: string | null;
          teacher_id: string | null;
          due_at: string | null;
          max_score: number;
          attachment_url: string | null;
          status: "draft" | "published" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          title_ar: string;
          description_ar?: string | null;
          course_id?: string | null;
          halaqa_id?: string | null;
          teacher_id?: string | null;
          due_at?: string | null;
          max_score?: number;
          attachment_url?: string | null;
          status?: "draft" | "published" | "archived";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          title_ar?: string;
          description_ar?: string | null;
          course_id?: string | null;
          halaqa_id?: string | null;
          teacher_id?: string | null;
          due_at?: string | null;
          max_score?: number;
          attachment_url?: string | null;
          status?: "draft" | "published" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      assignment_submissions: {
        Row: {
          id: string;
          assignment_id: string;
          user_id: string;
          submission_text: string | null;
          submission_url: string | null;
          status: "submitted" | "graded" | "resubmit";
          score: number | null;
          teacher_note: string | null;
          graded_by: string | null;
          graded_at: string | null;
          submitted_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          assignment_id: string;
          user_id: string;
          submission_text?: string | null;
          submission_url?: string | null;
          status?: "submitted" | "graded" | "resubmit";
          score?: number | null;
          teacher_note?: string | null;
          graded_by?: string | null;
          graded_at?: string | null;
        };
        Update: {
          submission_text?: string | null;
          submission_url?: string | null;
          status?: "submitted" | "graded" | "resubmit";
          score?: number | null;
          teacher_note?: string | null;
          graded_by?: string | null;
          graded_at?: string | null;
        };
        Relationships: [];
      };
      library_items: {
        Row: {
          id: string;
          title_ar: string;
          author_ar: string | null;
          category: "books" | "mutun" | "tajweed" | "audio" | "other";
          description_ar: string | null;
          external_url: string;
          provider: string | null;
          source_license_note: string;
          status: "draft" | "published" | "archived";
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          title_ar: string;
          author_ar?: string | null;
          category?: "books" | "mutun" | "tajweed" | "audio" | "other";
          description_ar?: string | null;
          external_url: string;
          provider?: string | null;
          source_license_note?: string;
          status?: "draft" | "published" | "archived";
          sort_order?: number;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          title_ar?: string;
          author_ar?: string | null;
          category?: "books" | "mutun" | "tajweed" | "audio" | "other";
          description_ar?: string | null;
          external_url?: string;
          provider?: string | null;
          source_license_note?: string;
          status?: "draft" | "published" | "archived";
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      ijazah_requests: {
        Row: {
          id: string;
          user_id: string;
          riwaya_label_ar: string;
          requirements_note: string | null;
          status: "pending" | "reviewing" | "approved" | "rejected" | "issued";
          teacher_id: string | null;
          admin_notes: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          riwaya_label_ar: string;
          requirements_note?: string | null;
          status?: "pending" | "reviewing" | "approved" | "rejected" | "issued";
          teacher_id?: string | null;
          admin_notes?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          status?: "pending" | "reviewing" | "approved" | "rejected" | "issued";
          teacher_id?: string | null;
          admin_notes?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      ijazah_records: {
        Row: {
          id: string;
          request_id: string | null;
          user_id: string;
          verification_code: string;
          student_name_snapshot: string;
          hide_student_name: boolean;
          riwaya_label_ar: string;
          issuer_name_ar: string;
          issued_at: string;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          request_id?: string | null;
          user_id: string;
          verification_code: string;
          student_name_snapshot: string;
          hide_student_name?: boolean;
          riwaya_label_ar: string;
          issuer_name_ar: string;
          issued_at?: string;
          revoked_at?: string | null;
        };
        Update: {
          hide_student_name?: boolean;
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          user_id: string;
          subject: string;
          category:
            "general" | "technical" | "academic" | "admissions" | "billing";
          message: string;
          status: "open" | "in_progress" | "resolved" | "closed";
          assigned_to: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          subject: string;
          category?:
            "general" | "technical" | "academic" | "admissions" | "billing";
          message: string;
          status?: "open" | "in_progress" | "resolved" | "closed";
          assigned_to?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          status?: "open" | "in_progress" | "resolved" | "closed";
          assigned_to?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      support_ticket_replies: {
        Row: {
          id: string;
          ticket_id: string;
          author_id: string;
          author_is_admin: boolean;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          ticket_id: string;
          author_id: string;
          author_is_admin?: boolean;
          body: string;
        };
        Update: {
          body?: string;
        };
        Relationships: [];
      };
      surveys: {
        Row: {
          id: string;
          title_ar: string;
          description_ar: string | null;
          questions_json: Json;
          status: "draft" | "published" | "closed";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          title_ar: string;
          description_ar?: string | null;
          questions_json?: Json;
          status?: "draft" | "published" | "closed";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          title_ar?: string;
          description_ar?: string | null;
          questions_json?: Json;
          status?: "draft" | "published" | "closed";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      survey_responses: {
        Row: {
          id: string;
          survey_id: string;
          user_id: string;
          answers_json: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          survey_id: string;
          user_id: string;
          answers_json?: Json;
        };
        Update: {
          answers_json?: Json;
        };
        Relationships: [];
      };
      parent_child_links: {
        Row: {
          id: string;
          parent_id: string;
          child_id: string;
          status: "pending" | "approved" | "revoked";
          approved_by: string | null;
          approved_at: string | null;
          revoked_by: string | null;
          revoked_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          parent_id: string;
          child_id: string;
          status?: "pending" | "approved" | "revoked";
          approved_by?: string | null;
          approved_at?: string | null;
          revoked_by?: string | null;
          revoked_at?: string | null;
          notes?: string | null;
        };
        Update: {
          status?: "pending" | "approved" | "revoked";
          approved_by?: string | null;
          approved_at?: string | null;
          revoked_by?: string | null;
          revoked_at?: string | null;
          notes?: string | null;
        };
        Relationships: [];
      };
      parent_invite_codes: {
        Row: {
          id: string;
          child_id: string;
          code_hash: string;
          created_by: string | null;
          used_by: string | null;
          used_at: string | null;
          expires_at: string;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          child_id: string;
          code_hash: string;
          created_by?: string | null;
          used_by?: string | null;
          used_at?: string | null;
          expires_at: string;
          revoked_at?: string | null;
        };
        Update: {
          used_by?: string | null;
          used_at?: string | null;
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      student_memorisation_plans: {
        Row: {
          id: string;
          student_id: string;
          teacher_id: string | null;
          plan_date: string;
          new_hifz_target: string;
          review_target: string;
          daily_wird_target: string;
          new_hifz_done: boolean;
          review_done: boolean;
          daily_wird_done: boolean;
          teacher_note: string | null;
          checked_off_at: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          student_id: string;
          teacher_id?: string | null;
          plan_date?: string;
          new_hifz_target?: string;
          review_target?: string;
          daily_wird_target?: string;
          new_hifz_done?: boolean;
          review_done?: boolean;
          daily_wird_done?: boolean;
          teacher_note?: string | null;
          checked_off_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          teacher_id?: string | null;
          plan_date?: string;
          new_hifz_target?: string;
          review_target?: string;
          daily_wird_target?: string;
          new_hifz_done?: boolean;
          review_done?: boolean;
          daily_wird_done?: boolean;
          teacher_note?: string | null;
          checked_off_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      placement_results: {
        Row: {
          id: string;
          user_id: string;
          quiz_id: string | null;
          attempt_id: string | null;
          score_percentage: number;
          suggested_level: "beginner" | "intermediate" | "advanced";
          suggested_halaqa_id: string | null;
          confirmed_level: "beginner" | "intermediate" | "advanced" | null;
          confirmed_halaqa_id: string | null;
          status: "suggested" | "confirmed";
          confirmed_by: string | null;
          confirmed_at: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          quiz_id?: string | null;
          attempt_id?: string | null;
          score_percentage?: number;
          suggested_level: "beginner" | "intermediate" | "advanced";
          suggested_halaqa_id?: string | null;
          confirmed_level?: "beginner" | "intermediate" | "advanced" | null;
          confirmed_halaqa_id?: string | null;
          status?: "suggested" | "confirmed";
          confirmed_by?: string | null;
          confirmed_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          confirmed_level?: "beginner" | "intermediate" | "advanced" | null;
          confirmed_halaqa_id?: string | null;
          status?: "suggested" | "confirmed";
          confirmed_by?: string | null;
          confirmed_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          description_ar: string | null;
          starts_at: string;
          ends_at: string | null;
          capacity: number;
          external_url: string | null;
          provider: string | null;
          status: "draft" | "published" | "archived";
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          title_ar: string;
          description_ar?: string | null;
          starts_at: string;
          ends_at?: string | null;
          capacity?: number;
          external_url?: string | null;
          provider?: string | null;
          status?: "draft" | "published" | "archived";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          title_ar?: string;
          description_ar?: string | null;
          starts_at?: string;
          ends_at?: string | null;
          capacity?: number;
          external_url?: string | null;
          provider?: string | null;
          status?: "draft" | "published" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      event_registrations: {
        Row: {
          id: string;
          event_id: string;
          user_id: string;
          status: "registered" | "cancelled";
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id: string;
          status?: "registered" | "cancelled";
        };
        Update: {
          status?: "registered" | "cancelled";
        };
        Relationships: [];
      };
      competitions: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          description_ar: string | null;
          rules_ar: string | null;
          starts_at: string;
          ends_at: string | null;
          external_url: string | null;
          status: "draft" | "published" | "archived";
          created_by: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          title_ar: string;
          description_ar?: string | null;
          rules_ar?: string | null;
          starts_at: string;
          ends_at?: string | null;
          external_url?: string | null;
          status?: "draft" | "published" | "archived";
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          slug?: string;
          title_ar?: string;
          description_ar?: string | null;
          rules_ar?: string | null;
          starts_at?: string;
          ends_at?: string | null;
          external_url?: string | null;
          status?: "draft" | "published" | "archived";
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      competition_results: {
        Row: {
          id: string;
          competition_id: string;
          user_id: string;
          result_label_ar: string;
          score: number | null;
          notes_ar: string | null;
          published_at: string | null;
          created_by: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          competition_id: string;
          user_id: string;
          result_label_ar: string;
          score?: number | null;
          notes_ar?: string | null;
          published_at?: string | null;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          result_label_ar?: string;
          score?: number | null;
          notes_ar?: string | null;
          published_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      teacher_applications: {
        Row: {
          id: string;
          user_id: string | null;
          full_name: string;
          email: string;
          phone: string | null;
          specialties_ar: string;
          qualifications_ar: string | null;
          qualifications_en: string | null;
          ijazah_ar: string | null;
          ijazah_en: string | null;
          experience_years: number | null;
          experience_ar: string | null;
          experience_en: string | null;
          riwayat: string[];
          languages: string[];
          cv_storage_path: string | null;
          bio_ar: string;
          sample_url: string | null;
          status:
            "pending" | "reviewing" | "interview" | "approved" | "rejected";
          review_notes: string | null;
          rejection_reason: string | null;
          reviewed_by: string | null;
          converted_user_id: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          full_name: string;
          email: string;
          phone?: string | null;
          specialties_ar: string;
          qualifications_ar?: string | null;
          qualifications_en?: string | null;
          ijazah_ar?: string | null;
          ijazah_en?: string | null;
          experience_years?: number | null;
          experience_ar?: string | null;
          experience_en?: string | null;
          riwayat?: string[];
          languages?: string[];
          cv_storage_path?: string | null;
          bio_ar: string;
          sample_url?: string | null;
          status?:
            "pending" | "reviewing" | "interview" | "approved" | "rejected";
          review_notes?: string | null;
          rejection_reason?: string | null;
          reviewed_by?: string | null;
          converted_user_id?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          status?:
            "pending" | "reviewing" | "interview" | "approved" | "rejected";
          review_notes?: string | null;
          rejection_reason?: string | null;
          reviewed_by?: string | null;
          converted_user_id?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      kids_resources: {
        Row: {
          id: string;
          title_ar: string;
          category: "stories" | "alphabet" | "recitation" | "games" | "videos";
          age_group: string;
          description_ar: string | null;
          external_url: string;
          provider: string | null;
          source_note: string;
          status: "draft" | "published" | "archived";
          sort_order: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          title_ar: string;
          category?: "stories" | "alphabet" | "recitation" | "games" | "videos";
          age_group?: string;
          description_ar?: string | null;
          external_url: string;
          provider?: string | null;
          source_note?: string;
          status?: "draft" | "published" | "archived";
          sort_order?: number;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          title_ar?: string;
          category?: "stories" | "alphabet" | "recitation" | "games" | "videos";
          age_group?: string;
          description_ar?: string | null;
          external_url?: string;
          provider?: string | null;
          source_note?: string;
          status?: "draft" | "published" | "archived";
          sort_order?: number;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      student_fee_invoices: {
        Row: {
          id: string;
          invoice_number: string;
          user_id: string;
          course_id: string | null;
          fee_type: "monthly" | "course" | "other";
          label_ar: string;
          amount_cents: number;
          discount_cents: number;
          paid_cents: number;
          currency: string;
          due_date: string;
          status: "due" | "partial" | "paid" | "overdue" | "waived";
          notes: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          invoice_number: string;
          user_id: string;
          course_id?: string | null;
          fee_type?: "monthly" | "course" | "other";
          label_ar: string;
          amount_cents: number;
          discount_cents?: number;
          paid_cents?: number;
          currency?: string;
          due_date: string;
          status?: "due" | "partial" | "paid" | "overdue" | "waived";
          notes?: string | null;
          created_by?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          discount_cents?: number;
          paid_cents?: number;
          status?: "due" | "partial" | "paid" | "overdue" | "waived";
          notes?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      manual_fee_payments: {
        Row: {
          id: string;
          invoice_id: string;
          user_id: string;
          receipt_number: string;
          amount_cents: number;
          method: "cash" | "wallet" | "transfer";
          reference_code: string | null;
          paid_at: string;
          recorded_by: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          invoice_id: string;
          user_id: string;
          receipt_number: string;
          amount_cents: number;
          method: "cash" | "wallet" | "transfer";
          reference_code?: string | null;
          paid_at?: string;
          recorded_by?: string | null;
          notes?: string | null;
        };
        Update: {
          reference_code?: string | null;
          notes?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      public_site_settings_view: {
        Row: {
          platform_name_ar: string;
          platform_name_en: string;
          tagline_ar: string;
          logo_light_media_id: string | null;
          logo_dark_media_id: string | null;
          favicon_media_id: string | null;
          color_preset: string;
          social_links: Json;
          contact_email: string | null;
          contact_phone: string | null;
          feature_toggles: Json;
          maintenance_mode: boolean;
          default_locale: string;
          numeral_style: "western" | "arabic_indic";
          logo_light_path: string | null;
          logo_dark_path: string | null;
          favicon_path: string | null;
          visibility_registry: Json;
          whatsapp_number: string;
          whatsapp_message_template: string;
          default_video_open_mode: "embed" | "external";
          video_completion_threshold_pct: number;
          motion_level: "full" | "reduced" | "off";
          pwa_enabled: boolean;
          pwa_offline_packs_enabled: boolean;
          pwa_audio_offline_enabled: boolean;
          pwa_install_prompt_enabled: boolean;
          pwa_kill_switch: boolean;
          pwa_manifest_name: string;
          pwa_manifest_short_name: string;
          recitation_recording_legal_approved: boolean;
          recitation_retention_days_reviewed: number;
          recitation_retention_days_unreviewed: number;
          tagline_en: string;
          nav_config: Json;
          footer_config: Json;
          site_images: Json;
          custom_colors: Json;
          supported_locales: string[];
        };
        Relationships: [];
      };
      student_quiz_options_view: {
        Row: {
          id: string;
          question_id: string;
          label_ar: string;
          sort_order: number;
        };
        Relationships: [];
      };
      public_live_sessions_view: {
        Row: {
          id: string;
          course_id: string | null;
          teacher_id: string;
          title_ar: string;
          description_ar: string | null;
          starts_at: string;
          ends_at: string;
          max_capacity: number | null;
          is_public_preview: boolean;
          status: "scheduled" | "live" | "completed" | "cancelled";
          is_demo: boolean;
          meeting_provider: string;
        };
        Relationships: [];
      };
      public_teachers_view: {
        Row: {
          id: string;
          full_name: string;
          avatar_media_id: string | null;
          bio_ar: string | null;
          teacher_title_ar: string | null;
          teacher_specialties: string[];
          teacher_slug: string | null;
          teacher_title_en: string | null;
          bio_en: string | null;
          qualifications_ar: string | null;
          qualifications_en: string | null;
          ijazah_ar: string | null;
          ijazah_en: string | null;
          experience_years: number | null;
          experience_ar: string | null;
          experience_en: string | null;
          riwayat: string[];
          languages: string[];
          teacher_photo_path: string | null;
          teacher_sort_order: number;
          teacher_public_visible: boolean;
        };
        Relationships: [];
      };
      public_halaqat_view: {
        Row: {
          id: string;
          slug: string;
          title_ar: string;
          description_ar: string | null;
          teacher_id: string | null;
          capacity: number;
          schedule_ar: string | null;
          timezone: string;
          days_of_week: number[];
          start_time_local: string | null;
          duration_minutes: number;
          status: string;
          created_at: string;
        };
        Relationships: [];
      };
      recitation_set_coverage_view: {
        Row: {
          set_id: string;
          files_count: number;
          present_surahs: number[];
          complete_surahs_count: number;
        };
        Relationships: [];
      };
      public_course_syllabus_view: {
        Row: {
          id: string;
          course_id: string;
          module_id: string;
          slug: string;
          title_ar: string;
          lesson_type: "video" | "audio" | "article" | "quiz";
          duration_seconds: number | null;
          is_free_preview: boolean;
          sort_order: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      apply_order_transition_atomic: {
        Args: {
          p_order_id: string;
          p_target_order_status:
            | "created"
            | "pending"
            | "pending_review"
            | "paid"
            | "failed"
            | "cancelled"
            | "refunded"
            | "partially_refunded";
          p_target_payment_status?:
            | "initiated"
            | "pending_review"
            | "succeeded"
            | "failed"
            | "refunded"
            | "partially_refunded"
            | null;
          p_refunded_cents?: number | null;
          p_reason?: string | null;
          p_actor_id?: string | null;
          p_provider_payment_id?: string | null;
          p_raw_webhook_payload?: Json | null;
          p_receipt_id?: string | null;
          p_receipt_review_status?: string | null;
        };
        Returns: Json;
      };
      auth_has_permission: {
        Args: { p_perm_key: string };
        Returns: boolean;
      };
      auth_is_role: {
        Args: { p_role_slug: string };
        Returns: boolean;
      };
      auth_is_enrolled: {
        Args: { p_course_id: string };
        Returns: boolean;
      };
      check_rate_limit: {
        Args: {
          p_bucket_key: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: Array<{ allowed: boolean; remaining: number }>;
      };
      get_session_meeting_link: {
        Args: { p_session_id: string };
        Returns: string | null;
      };
      book_live_session: {
        Args: { p_session_id: string };
        Returns: string;
      };
      cancel_live_session_booking: {
        Args: { p_session_id: string };
        Returns: string;
      };
      get_admin_analytics_summary: {
        Args: { p_days?: number };
        Returns: Json;
      };
      get_admin_lesson_funnel: {
        Args: { p_limit?: number };
        Returns: Array<{
          lesson_id: string;
          lesson_title_ar: string;
          course_title_ar: string;
          started_learners: number;
          completed_learners: number;
          dropoff_learners: number;
          completion_rate_pct: number;
        }>;
      };
      get_teacher_enrolled_students: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{
          enrollment_id: string;
          course_id: string;
          course_title_ar: string;
          student_id: string;
          student_name: string;
          enrollment_status: "active" | "revoked" | "expired";
          enrolled_at: string;
          completed_lessons_count: number;
        }>;
      };
      verify_certificate_by_code: {
        Args: { p_code: string };
        Returns: Json;
      };
      sync_legacy_reciters_to_multi_riwaya: {
        Args: { p_reciter_id?: string | null };
        Returns: Json;
      };
      register_for_event_atomic: {
        Args: { p_event_id: string; p_user_id: string };
        Returns: Json;
      };
      record_manual_fee_payment_atomic: {
        Args: {
          p_invoice_id: string;
          p_pay_cents: number;
          p_method: string;
          p_receipt_number: string;
          p_actor_id: string;
          p_reference_code?: string | null;
          p_notes?: string | null;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
