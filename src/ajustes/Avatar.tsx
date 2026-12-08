import { iniciales } from '../core/preferencias'

/** The round face of the account: the photo, or the initials on green. */
export function Avatar({ foto, nombre, correo, tam = 36 }: { foto: string | null; nombre: string | null; correo: string | null; tam?: number }) {
  return (
    <span className="avatar" style={{ width: tam, height: tam, fontSize: Math.round(tam * 0.4) }} aria-hidden="true">
      {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : iniciales(nombre, correo)}
    </span>
  )
}
