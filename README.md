# AdPilot — Demo

Demo navegable de **AdPilot**, un panel para automatizar campañas de **Meta Ads**: subir creativos,
escribir copies con IA, gestionar campañas y dejar que reglas optimicen el rendimiento solas.

> ⚠️ **Es una demo con datos 100% inventados.** No se conecta a ninguna cuenta real de Meta, no usa
> base de datos ni guarda nada. Todo vive en la memoria del navegador: si recargás la página, vuelve
> al estado inicial. Es una versión sin backend pensada para mostrar la interfaz.

## 🔗 Ver la demo

Una vez publicada en GitHub Pages, la demo queda en:

```
https://<tu-usuario>.github.io/<nombre-del-repo>/
```

(El link exacto aparece en la pestaña **Actions → Deploy demo a GitHub Pages** cuando termina el deploy.)

## Qué se puede explorar

- **Resumen**: KPIs con semáforos, pacing de presupuesto y embudo de conversión.
- **Anuncios**: galería con métricas; tocá el menú (⋮) para pausar, escalar, duplicar, etc.
- **Campañas**: árbol de campañas y conjuntos, con acciones.
- **Subir y crear**: flujo Drive → Meta con generador de copies por IA (simulado).
- **Automatización**: motor de reglas (condición → acción) con log de ejecuciones.
- **Analytics**, **Productos**, **Plan y ajustes**: el resto del panel.

Todo es responsive: andá probándolo también desde el celular.

## Correr localmente

```bash
npm install
npm run dev
# abrí http://localhost:3000
```

## Publicar en GitHub Pages

1. Subí este repo a GitHub (público).
2. En **Settings → Pages**, en *Build and deployment*, elegí **GitHub Actions** como Source.
3. Cada `push` a `main` publica la demo automáticamente (workflow en `.github/workflows/deploy.yml`).

## Stack

Next.js (App Router) · React · Tailwind CSS · Zustand · exportación estática (`output: export`).

La versión real (no incluida acá) usa Postgres, la Graph API de Meta y login con Google. En esta demo
todo eso está reemplazado por datos simulados en `src/lib/demo-data.ts` y `src/app/actions.ts`.
