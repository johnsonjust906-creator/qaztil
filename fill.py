"""Replace the placeholders in the compiled site with values from the environment."""
import os
import pathlib
import shutil
import sys

site = pathlib.Path(sys.argv[1])
values = {
    "https://supabase-url.invalid": os.environ["SUPABASE_URL"],
    "__SUPABASE_KEY__": os.environ["SUPABASE_KEY"],
}
if not all(values.values()):
    sys.exit("SUPABASE_URL and SUPABASE_KEY must be set")

found = set()
for path in [*site.rglob("*.js"), *site.rglob("*.html")]:
    text = path.read_text(encoding="utf-8")
    for placeholder, value in values.items():
        if placeholder in text:
            found.add(placeholder)
            text = text.replace(placeholder, value)
    path.write_text(text, encoding="utf-8")
if found != set(values):
    sys.exit("Placeholders missing from the compiled site")

# GitHub Pages serves 404.html for unknown paths, so deep links open the app.
shutil.copy(site / "index.html", site / "404.html")
