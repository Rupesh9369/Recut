# Lemo-Opuscar styles

A short film made entirely in code, in one of the styles of the Lemo-Opuscar library. The style the user picked is named after the # in the path of their pick (skills/opuscar/SKILL.md#<slug>).

1. Get the library into ./lemo-opuscar in your work folder, unless it is already there:
   git clone --filter=blob:none --no-checkout https://github.com/lemomo-ai/lemo-opuscar.git lemo-opuscar
   cd lemo-opuscar
   git sparse-checkout set --no-cone "/*" "!/styles/*/demo/" "!/styleboard/" "!/docs/readme/"
   git checkout 439b98af08b04400f8fd8a8dd19cd773c0c96532
2. Read lemo-opuscar/AGENTS.md, then lemo-opuscar/styles/<slug>/STYLE.md, and make the film as they say. Install the packages they need inside that folder only, never system wide.
3. Ask at most one short round of questions. Deliver the finished MP4 with the deliver tool.
4. Tell the user once that the style comes from Lemo-Opuscar by Lemomo (LemoLab).
