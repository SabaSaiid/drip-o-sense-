# Move from ORKESTR

[ORKESTR](https://github.com/sinhaaditya5/orkestr-platform) stays as it is, with its history. Drip-Sense is a new
repository; nothing is deleted.

## Reuse
Working rules, CI shape, agent setup, Tailwind and shadcn/ui conventions, testing habits. The ORKESTR app has no
product features to port.

## Drop
Planner, talent matching, payments, Supabase, AI SDK, 3D web scene.

## Add
ESP-IDF, Mosquitto, MQTT client, Fastify, SQLite driver, Vite.

## Tool review
| Tool | Decision | Reason |
|---|---|---|
| Claude Code | Keep | Planning and review |
| OpenCode | Keep | Implementation |
| OmniRoute | Keep | Model routing |
| ECC | Modify | Keep general commands and skills; drop web-database ones |
| Qwen3-Coder | Keep | Coding model; unverified with a real key |
| Hugging Face | Modify | Model reference only |
| Google Colab | Remove | No training work |
| Three.js, React Three Fiber | Remove | Dashboard needs no 3D |
| 21st.dev, Hairline UI | Remove | shadcn/ui is enough |
| Unslop, Hallmark | Modify | Optional design review for the dashboard |
| Astryx | Remove | Second styling system |
| TRELLIS.2, Hunyuan3D | Remove | Hardware needs dimensioned CAD |
| Qwen3-TTS | Future | Spoken alerts in local languages, pre-recorded |
| Wan-Animate-2, MapAnything | Remove | No use |

## Steps
1. Add documents and hardware concept (this change).
2. After approval, copy agent config and rewrite its project instructions.
3. Scaffold `firmware/`, then `hub/` and `dashboard/`.
