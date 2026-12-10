export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      billetera_movimientos: {
        Row: {
          conductor_id: string
          creado_en: string
          descripcion: string | null
          estado: "pendiente" | "completado" | "fallido"
          id: string
          monto: number
          openpay_order_id: string | null
          referencia_pago: string | null
          tipo: "recarga" | "comision_viaje" | "retiro" | "ajuste"
        }
        Insert: {
          conductor_id: string
          creado_en?: string
          descripcion?: string | null
          estado?: "pendiente" | "completado" | "fallido"
          id?: string
          monto: number
          openpay_order_id?: string | null
          referencia_pago?: string | null
          tipo: "recarga" | "comision_viaje" | "retiro" | "ajuste"
        }
        Update: {
          conductor_id?: string
          creado_en?: string
          descripcion?: string | null
          estado?: "pendiente" | "completado" | "fallido"
          id?: string
          monto?: number
          openpay_order_id?: string | null
          referencia_pago?: string | null
          tipo?: "recarga" | "comision_viaje" | "retiro" | "ajuste"
        }
        Relationships: [
          {
            foreignKeyName: "billetera_movimientos_conductor_id_fkey"
            columns: ["conductor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      calificaciones: {
        Row: {
          autor_id: string
          comentario: string | null
          creado_en: string
          etiquetas: string[] | null
          id: string
          puntuacion: number
          receptor_id: string
          viaje_id: string
        }
        Insert: {
          autor_id: string
          comentario?: string | null
          creado_en?: string
          etiquetas?: string[] | null
          id?: string
          puntuacion: number
          receptor_id: string
          viaje_id: string
        }
        Update: {
          autor_id?: string
          comentario?: string | null
          creado_en?: string
          etiquetas?: string[] | null
          id?: string
          puntuacion?: number
          receptor_id?: string
          viaje_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calificaciones_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calificaciones_receptor_id_fkey"
            columns: ["receptor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calificaciones_viaje_id_fkey"
            columns: ["viaje_id"]
            isOneToOne: false
            referencedRelation: "viajes"
            referencedColumns: ["id"]
          },
        ]
      }
      conductores_perfil: {
        Row: {
          calificacion_promedio: number | null
          en_linea: boolean | null
          estado: Database["public"]["Enums"]["estado_verificacion"] | null
          lat_actual: number | null
          lng_actual: number | null
          saldo_billetera: number | null
          usuario_id: string
          viajes_completados: number | null
        }
        Insert: {
          calificacion_promedio?: number | null
          en_linea?: boolean | null
          estado?: Database["public"]["Enums"]["estado_verificacion"] | null
          lat_actual?: number | null
          lng_actual?: number | null
          saldo_billetera?: number | null
          usuario_id: string
          viajes_completados?: number | null
        }
        Update: {
          calificacion_promedio?: number | null
          en_linea?: boolean | null
          estado?: Database["public"]["Enums"]["estado_verificacion"] | null
          lat_actual?: number | null
          lng_actual?: number | null
          saldo_billetera?: number | null
          usuario_id?: string
          viajes_completados?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "conductores_perfil_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      destinos_frecuentes: {
        Row: {
          creado_en: string
          direccion: string
          id: string
          latitud: number
          longitud: number
          nombre: string
          usuario_id: string
        }
        Insert: {
          creado_en?: string
          direccion: string
          id?: string
          latitud: number
          longitud: number
          nombre: string
          usuario_id: string
        }
        Update: {
          creado_en?: string
          direccion?: string
          id?: string
          latitud?: number
          longitud?: number
          nombre?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "destinos_frecuentes_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos: {
        Row: {
          estado: Database["public"]["Enums"]["estado_verificacion"] | null
          fecha_vencimiento: string | null
          fecha_subida: string
          id: string
          motivo_rechazo: string | null
          tipo: Database["public"]["Enums"]["tipo_documento"]
          url_archivo: string
          usuario_id: string
        }
        Insert: {
          estado?: Database["public"]["Enums"]["estado_verificacion"] | null
          fecha_vencimiento?: string | null
          fecha_subida?: string
          id?: string
          motivo_rechazo?: string | null
          tipo: Database["public"]["Enums"]["tipo_documento"]
          url_archivo: string
          usuario_id: string
        }
        Update: {
          estado?: Database["public"]["Enums"]["estado_verificacion"] | null
          fecha_vencimiento?: string | null
          fecha_subida?: string
          id?: string
          motivo_rechazo?: string | null
          tipo?: Database["public"]["Enums"]["tipo_documento"]
          url_archivo?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      reclamaciones: {
        Row: {
          codigo_reclamacion: string
          creado_en: string
          descripcion_bien_contratado: string
          detalle_reclamacion: string
          direccion: string | null
          email: string
          id: string
          monto_reclamado: number
          nombre_completo: string
          numero_documento: string
          pedido_consumidor: string
          telefono: string
          tipo: "reclamo" | "queja"
          tipo_documento: "DNI" | "CE" | "RUC"
          usuario_id: string | null
        }
        Insert: {
          codigo_reclamacion: string
          creado_en?: string
          descripcion_bien_contratado: string
          detalle_reclamacion: string
          direccion?: string | null
          email: string
          id?: string
          monto_reclamado?: number
          nombre_completo: string
          numero_documento: string
          pedido_consumidor: string
          telefono: string
          tipo: "reclamo" | "queja"
          tipo_documento: "DNI" | "CE" | "RUC"
          usuario_id: string | null
        }
        Update: {
          codigo_reclamacion?: string
          creado_en?: string
          descripcion_bien_contratado?: string
          detalle_reclamacion?: string
          direccion?: string | null
          email?: string
          id?: string
          monto_reclamado?: number
          nombre_completo?: string
          numero_documento?: string
          pedido_consumidor?: string
          telefono?: string
          tipo?: "reclamo" | "queja"
          tipo_documento?: "DNI" | "CE" | "RUC"
          usuario_id?: string | null
        }
        Relationships: []
      }
      reclamaciones_libro: {
        Row: {
          apoderado_dni: string | null
          apoderado_nombre: string | null
          atendido_en: string | null
          codigo_correlativo: string
          consumidor_direccion: string
          consumidor_dni: string
          consumidor_email: string
          consumidor_menor_edad: boolean | null
          consumidor_nombre: string
          consumidor_telefono: string
          consumidor_tipo_doc: string
          creado_en: string
          descripcion_hechos: string
          estado: string
          id: string
          monto_reclamado: number
          pedido_concreto: string
          respuesta_oficial: string | null
          tipo_bien: string
          tipo_reclamo: string
        }
        Insert: {
          apoderado_dni?: string | null
          apoderado_nombre?: string | null
          atendido_en?: string | null
          codigo_correlativo: string
          consumidor_direccion: string
          consumidor_dni: string
          consumidor_email: string
          consumidor_menor_edad?: boolean | null
          consumidor_nombre: string
          consumidor_telefono: string
          consumidor_tipo_doc?: string
          creado_en?: string
          descripcion_hechos: string
          estado?: string
          id?: string
          monto_reclamado?: number
          pedido_concreto: string
          respuesta_oficial?: string | null
          tipo_bien?: string
          tipo_reclamo: string
        }
        Update: {
          apoderado_dni?: string | null
          apoderado_nombre?: string | null
          atendido_en?: string | null
          codigo_correlativo?: string
          consumidor_direccion?: string
          consumidor_dni?: string
          consumidor_email?: string
          consumidor_menor_edad?: boolean | null
          consumidor_nombre?: string
          consumidor_telefono?: string
          consumidor_tipo_doc?: string
          creado_en?: string
          descripcion_hechos?: string
          estado?: string
          id?: string
          monto_reclamado?: number
          pedido_concreto?: string
          respuesta_oficial?: string | null
          tipo_bien?: string
          tipo_reclamo?: string
        }
        Relationships: []
      }
      contraofertas_viaje: {
        Row: {
          conductor_id: string
          creado_en: string
          estado: string
          expira_en: string
          id: string
          tarifa_ofertada: number
          tiempo_llegada_min: number
          viaje_id: string
          actualizado_en: string
        }
        Insert: {
          conductor_id: string
          creado_en?: string
          estado?: string
          expira_en?: string
          id?: string
          tarifa_ofertada: number
          tiempo_llegada_min?: number
          viaje_id: string
          actualizado_en?: string
        }
        Update: {
          conductor_id?: string
          creado_en?: string
          estado?: string
          expira_en?: string
          id?: string
          tarifa_ofertada?: number
          tiempo_llegada_min?: number
          viaje_id?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "contraofertas_viaje_viaje_id_fkey"
            columns: ["viaje_id"]
            isOneToOne: false
            referencedRelation: "viajes"
            referencedColumns: ["id"]
          },
        ]
      }
      mensajes_viaje: {
        Row: {
          contenido: string
          creado_en: string
          id: string
          leido: boolean | null
          remitente_id: string
          viaje_id: string
          tipo: "texto" | "audio" | "quick_reply"
          audio_url: string | null
          duracion_segundos: number | null
        }
        Insert: {
          contenido: string
          creado_en?: string
          id?: string
          leido?: boolean | null
          remitente_id: string
          viaje_id: string
          tipo?: "texto" | "audio" | "quick_reply"
          audio_url?: string | null
          duracion_segundos?: number | null
        }
        Update: {
          contenido?: string
          creado_en?: string
          id?: string
          leido?: boolean | null
          remitente_id?: string
          viaje_id?: string
          tipo?: "texto" | "audio" | "quick_reply"
          audio_url?: string | null
          duracion_segundos?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mensajes_viaje_remitente_id_fkey"
            columns: ["remitente_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mensajes_viaje_viaje_id_fkey"
            columns: ["viaje_id"]
            isOneToOne: false
            referencedRelation: "viajes"
            referencedColumns: ["id"]
          },
        ]
      }
      pasajeros_perfil: {
        Row: {
          calificacion_promedio: number | null
          preferencias: Json | null
          usuario_id: string
        }
        Insert: {
          calificacion_promedio?: number | null
          preferencias?: Json | null
          usuario_id: string
        }
        Update: {
          calificacion_promedio?: number | null
          preferencias?: Json | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pasajeros_perfil_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      transacciones: {
        Row: {
          conductor_id: string
          creado_en: string
          id: string
          monto: number
          tipo: Database["public"]["Enums"]["tipo_transaccion"]
          viaje_id: string | null
        }
        Insert: {
          conductor_id: string
          creado_en?: string
          id?: string
          monto: number
          tipo: Database["public"]["Enums"]["tipo_transaccion"]
          viaje_id?: string | null
        }
        Update: {
          conductor_id?: string
          creado_en?: string
          id?: string
          monto?: number
          tipo?: Database["public"]["Enums"]["tipo_transaccion"]
          viaje_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transacciones_conductor_id_fkey"
            columns: ["conductor_id"]
            isOneToOne: false
            referencedRelation: "conductores_perfil"
            referencedColumns: ["usuario_id"]
          },
          {
            foreignKeyName: "transacciones_viaje_id_fkey"
            columns: ["viaje_id"]
            isOneToOne: false
            referencedRelation: "viajes"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios: {
        Row: {
          apellidos: string
          avatar_url: string | null
          creado_en: string
          dni: string | null
          fecha_nacimiento: string | null
          expo_push_token: string | null
          foto_url: string | null
          id: string
          nombre: string
          rol: Database["public"]["Enums"]["rol_usuario"] | null
          telefono: string
          estado_cuenta: string
          desactivado_en: string | null
          motivo_desactivacion: string | null
        }
        Insert: {
          apellidos: string
          avatar_url?: string | null
          creado_en?: string
          dni?: string | null
          fecha_nacimiento?: string | null
          expo_push_token?: string | null
          foto_url?: string | null
          id: string
          nombre: string
          rol?: Database["public"]["Enums"]["rol_usuario"] | null
          telefono: string
          estado_cuenta?: string
          desactivado_en?: string | null
          motivo_desactivacion?: string | null
        }
        Update: {
          apellidos?: string
          avatar_url?: string | null
          creado_en?: string
          dni?: string | null
          fecha_nacimiento?: string | null
          expo_push_token?: string | null
          foto_url?: string | null
          id?: string
          nombre?: string
          rol?: Database["public"]["Enums"]["rol_usuario"] | null
          telefono?: string
          estado_cuenta?: string
          desactivado_en?: string | null
          motivo_desactivacion?: string | null
        }
        Relationships: []
      }
      vehiculos: {
        Row: {
          activo: boolean | null
          anio: number | null
          capacidad: number | null
          color: string
          conductor_id: string
          creado_en: string
          id: string
          marca: string
          modelo: string
          placa: string
        }
        Insert: {
          activo?: boolean | null
          anio?: number | null
          capacidad?: number | null
          color: string
          conductor_id: string
          creado_en?: string
          id?: string
          marca: string
          modelo: string
          placa: string
        }
        Update: {
          activo?: boolean | null
          anio?: number | null
          capacidad?: number | null
          color?: string
          conductor_id?: string
          creado_en?: string
          id?: string
          marca?: string
          modelo?: string
          placa?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehiculos_conductor_id_fkey"
            columns: ["conductor_id"]
            isOneToOne: false
            referencedRelation: "conductores_perfil"
            referencedColumns: ["usuario_id"]
          },
        ]
      }
      verificaciones_telefono: {
        Row: {
          consumido: boolean
          creado_en: string
          expira_en: string
          id: string
          pin_id: string
          telefono: string
          verificado: boolean
        }
        Insert: {
          consumido?: boolean
          creado_en?: string
          expira_en: string
          id?: string
          pin_id: string
          telefono: string
          verificado?: boolean
        }
        Update: {
          consumido?: boolean
          creado_en?: string
          expira_en?: string
          id?: string
          pin_id?: string
          telefono?: string
          verificado?: boolean
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          actualizado_en: string
          id: string
          plataforma: "android" | "ios" | "web"
          token: string
          usuario_id: string
        }
        Insert: {
          actualizado_en?: string
          id?: string
          plataforma?: "android" | "ios" | "web"
          token: string
          usuario_id: string
        }
        Update: {
          actualizado_en?: string
          id?: string
          plataforma?: "android" | "ios" | "web"
          token?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      viajes: {
        Row: {
          aceptado_en: string | null
          actualizado_en: string | null
          conductor_id: string | null
          creado_en: string
          destino_lat: number
          destino_lng: number
          destino_texto: string
          distancia_km: number | null
          estado: Database["public"]["Enums"]["estado_viaje"] | null
          finalizado_en: string | null
          id: string
          metodo_pago: string | null
          origen_lat: number
          origen_lng: number
          origen_texto: string
          pasajero_id: string
          tarifa_estimada: number
          tarifa_final: number | null
          motivo_cancelacion: string | null
          cancelado_por: string | null
          paga_con: number | null
          vuelto_estimado: number | null
          tipo_servicio: "normal" | "express" | null
          pago_estado: "pendiente" | "recibido" | null
          pago_confirmado_en: string | null
          pago_confirmado_por: string | null
        }
        Insert: {
          aceptado_en?: string | null
          actualizado_en?: string | null
          conductor_id?: string | null
          creado_en?: string
          destino_lat: number
          destino_lng: number
          destino_texto: string
          distancia_km?: number | null
          estado?: Database["public"]["Enums"]["estado_viaje"] | null
          finalizado_en?: string | null
          id?: string
          metodo_pago?: string | null
          origen_lat: number
          origen_lng: number
          origen_texto: string
          pasajero_id: string
          tarifa_estimada: number
          tarifa_final?: number | null
          motivo_cancelacion?: string | null
          cancelado_por?: string | null
          paga_con?: number | null
          vuelto_estimado?: number | null
          tipo_servicio?: "normal" | "express" | null
          pago_estado?: "pendiente" | "recibido" | null
          pago_confirmado_en?: string | null
          pago_confirmado_por?: string | null
        }
        Update: {
          aceptado_en?: string | null
          actualizado_en?: string | null
          conductor_id?: string | null
          creado_en?: string
          destino_lat?: number
          destino_lng?: number
          destino_texto?: string
          distancia_km?: number | null
          estado?: Database["public"]["Enums"]["estado_viaje"] | null
          finalizado_en?: string | null
          id?: string
          metodo_pago?: string | null
          origen_lat?: number
          origen_lng?: number
          origen_texto?: string
          pasajero_id?: string
          tarifa_estimada?: number
          tarifa_final?: number | null
          motivo_cancelacion?: string | null
          cancelado_por?: string | null
          paga_con?: number | null
          vuelto_estimado?: number | null
          tipo_servicio?: "normal" | "express" | null
          pago_estado?: "pendiente" | "recibido" | null
          pago_confirmado_en?: string | null
          pago_confirmado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "viajes_conductor_id_fkey"
            columns: ["conductor_id"]
            isOneToOne: false
            referencedRelation: "conductores_perfil"
            referencedColumns: ["usuario_id"]
          },
          {
            foreignKeyName: "viajes_pasajero_id_fkey"
            columns: ["pasajero_id"]
            isOneToOne: false
            referencedRelation: "pasajeros_perfil"
            referencedColumns: ["usuario_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      completar_perfil_oauth: {
        Args: {
          p_rol: string
          p_nombre: string
          p_apellidos: string
          p_telefono: string
          p_dni: string
          p_fecha_nacimiento?: string
        }
        Returns: undefined
      }
      recargar_billetera_conductor: {
        Args: {
          p_conductor_id: string;
          p_monto: number;
          p_referencia_pago: string;
          p_descripcion?: string;
        };
        Returns: Json;
      };
      verificar_disponibilidad_cuenta: {
        Args: {
          p_email?: string | null;
          p_telefono?: string | null;
        };
        Returns: {
          ok: boolean;
          email_disponible: boolean;
          telefono_disponible: boolean;
        };
      };
      obtener_datos_viaje_conductor: {
        Args: {
          p_viaje_id: string;
        };
        Returns: {
          ok: boolean;
          viaje_id: string;
          pasajero_primer_nombre: string;
          pasajero_avatar: string | null;
          pasajero_calificacion: number;
          origen_texto: string;
          origen_lat: number;
          origen_lng: number;
          destino_texto: string;
          destino_lat: number;
          destino_lng: number;
          tarifa: number;
          metodo_pago: string;
          estado: string;
        };
      };
      registrar_documento_conductor: {
        Args: {
          p_tipo:
            Database["public"]["Enums"]["tipo_documento"];
          p_ruta: string;
        };
        Returns: undefined;
      };
      reportar_incidente: {
        Args: { p_tipo: string; p_descripcion: string; p_viaje_id?: string | null }
        Returns: Json
      }
      obtener_motivo_expediente_kyc: { Args: Record<never, never>; Returns: string | null };
      reservar_otp_conductor: { Args: { p_telefono: string }; Returns: Json }
      cancelar_viaje_pasajero: {
        Args: { p_viaje_id: string; p_motivo?: string | null }
        Returns: undefined
      }
      cambiar_estado_viaje: {
        Args: { p_viaje_id: string; p_nuevo_estado: string }
        Returns: {
          ok: boolean
          viaje_id: string
          estado_anterior: string
          estado_nuevo: string
        }
      }
      cancelar_viaje_conductor: {
        Args: { p_viaje_id: string; p_motivo: string }
        Returns: {
          ok: boolean
          viaje_id: string
          reabierto: boolean
          motivo: string
        }
      }
      aceptar_viaje: { Args: { p_viaje_id: string }; Returns: undefined }
      finalizar_viaje: { Args: { p_viaje_id: string }; Returns: undefined }
      confirmar_pago_viaje: { Args: { p_viaje_id: string }; Returns: Json }
      eliminar_mi_cuenta: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      obtener_conductor_viaje: {
        Args: { p_viaje_id: string }
        Returns: {
          nombre: string
          apellidos: string
          foto_url: string | null
          telefono: string
          calificacion: number | null
          viajes_completados: number | null
          placa: string | null
          marca: string | null
          modelo: string | null
          color: string | null
          lat_actual: number | null
          lng_actual: number | null
        }[]
      }
      crear_contraoferta: {
        Args: {
          p_viaje_id: string
          p_tarifa: number
          p_tiempo_llegada_min?: number
        }
        Returns: Json
      }
      seleccionar_oferta_viaje: {
        Args: {
          p_oferta_id: string
        }
        Returns: Json
      }
      cotizar_viaje: {
        Args: {
          p_origen_lat: number
          p_origen_lng: number
          p_destino_lat: number
          p_destino_lng: number
          p_tipo_servicio: "normal" | "express"
        }
        Returns: number
      }
      solicitar_viaje_con_servicio: {
        Args: {
          p_origen_texto: string
          p_destino_texto: string
          p_origen_lat: number
          p_origen_lng: number
          p_destino_lat: number
          p_destino_lng: number
          p_metodo_pago: string
          p_paga_con: number | null
          p_tipo_servicio: "normal" | "express"
        }
        Returns: Json
      }
      solicitar_viaje: {
        Args: {
          p_origen_texto: string
          p_destino_texto: string
          p_origen_lat: number
          p_origen_lng: number
          p_destino_lat: number
          p_destino_lng: number
          p_metodo_pago?: string | null
          p_tipo_servicio?: string | null
          p_paga_con?: number | null
        }
        Returns: Json
      }
      obtener_pasajero_viaje: {
        Args: { p_viaje_id: string }
        Returns: {
          nombre: string
          apellidos: string
          foto_url: string | null
          telefono: string | null
          calificacion: number | null
          viajes_completados: number | null
        }[]
      }
    }
    Enums: {
      estado_verificacion: "pendiente" | "aprobado" | "rechazado" | "suspendido"
      estado_viaje:
        | "buscando"
        | "aceptado"
        | "en_camino_origen"
        | "esperando_pasajero"
        | "en_viaje"
        | "finalizado"
        | "cancelado_pasajero"
        | "cancelado_conductor"
      rol_usuario: "pasajero" | "conductor" | "admin"
      tipo_documento:
        | "DNI"
        | "DNI_FRONTAL"
        | "DNI_POSTERIOR"
        | "SELFIE"
        | "LICENCIA"
        | "SOAT"
        | "ANTECEDENTES"
        | "FOTO_VEHICULO"
        | "DOCUMENTO_ADICIONAL"
      tipo_transaccion:
        | "cobro_viaje"
        | "pago_comision"
        | "retiro_banco"
        | "bono"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      estado_verificacion: ["pendiente", "aprobado", "rechazado", "suspendido"],
      estado_viaje: [
        "buscando",
        "aceptado",
        "en_camino_origen",
        "esperando_pasajero",
        "en_viaje",
        "finalizado",
        "cancelado_pasajero",
        "cancelado_conductor",
      ],
      rol_usuario: ["pasajero", "conductor", "admin"],
      tipo_documento: [
        "DNI",
        "DNI_FRONTAL",
        "DNI_POSTERIOR",
        "SELFIE",
        "LICENCIA",
        "SOAT",
        "ANTECEDENTES",
        "FOTO_VEHICULO",
        "DOCUMENTO_ADICIONAL",
      ],
      tipo_transaccion: [
        "cobro_viaje",
        "pago_comision",
        "retiro_banco",
        "bono",
      ],
    },
  },
} as const
