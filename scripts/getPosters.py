import json
import requests
import os
import tempfile
import time
from datetime import date
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import io

POSTER_KEEP_DAYS = 60
POSTER_REFRESH_DAYS = 7

def download_poster(url, dest_path):
    """Downloads one poster to dest_path. Returns True on success."""
    try:
        response = requests.get(url, timeout=30)
        response.raise_for_status()
        Path(dest_path).write_bytes(response.content)
        return True
    except requests.RequestException as e:
        print(f"✗ Failed to download {url}: {e}")
        return False


def create_poster_variants(poster_path, slug, variants_dir):
    """
    Creates social media variants of a poster image.

    Args:
        poster_path (str): Path to the original poster
        slug (str): Movie slug for naming
        variants_dir (str): Directory to save variants
    """
    try:
        # Create variants directory if it doesn't exist
        og_dir = os.path.join(variants_dir, "og")  # 1200x630
        square_dir = os.path.join(variants_dir, "square")  # 600x600
        os.makedirs(og_dir, exist_ok=True)
        os.makedirs(square_dir, exist_ok=True)

        # Open the original poster
        with Image.open(poster_path) as img:
            # Convert to RGB if necessary
            if img.mode != "RGB":
                img = img.convert("RGB")

            # Create Open Graph variant (1200x630)
            og_variant = create_og_variant(img, slug)
            og_path = os.path.join(og_dir, f"{slug}.png")  # Changed to .png
            og_variant.save(og_path, "PNG", quality=95)  # Changed to PNG format

            # Create square variant (600x600)
            square_variant = create_square_variant(img, slug)
            square_path = os.path.join(square_dir, f"{slug}.png")  # Changed to .png
            square_variant.save(square_path, "PNG", quality=95)  # Changed to PNG format

            print(f"✓ Created variants for: {slug}")
            return True

    except Exception as e:
        print(f"✗ Failed to create variants for {slug}: {e}")
        return False


def create_og_variant(img, slug):
    """Creates a 1200x630 Open Graph variant with blurred background padding"""
    target_width, target_height = 1200, 630

    # Calculate scaling to fit within target dimensions (not fill)
    scale_x = target_width / img.width
    scale_y = target_height / img.height
    scale = min(scale_x, scale_y)  # Use smaller scale to fit completely

    new_width = int(img.width * scale)
    new_height = int(img.height * scale)

    # Create blurred background
    background = create_blurred_background(img, target_width, target_height)

    # Resize the main image while preserving aspect ratio
    resized = img.resize((new_width, new_height), Image.Resampling.LANCZOS)

    # Center the resized image on the blurred background
    x_offset = (target_width - new_width) // 2
    y_offset = (target_height - new_height) // 2
    background.paste(resized, (x_offset, y_offset))

    # Add logo with drop shadow - use square logo for OG variant
    add_logo(background, position="bottom-left", size=300, variant_type="og")

    return background


def create_square_variant(img, slug):
    """Creates a 600x600 square variant with blurred background padding"""
    target_size = 600

    # Calculate scaling to fit within square dimensions
    scale = target_size / max(img.width, img.height)  # Use max to ensure it fits
    new_width = int(img.width * scale)
    new_height = int(img.height * scale)

    # Create blurred background
    background = create_blurred_background(img, target_size, target_size)

    # Resize the main image while preserving aspect ratio
    resized = img.resize((new_width, new_height), Image.Resampling.LANCZOS)

    # Center the resized image on the blurred background between the logo on the left and the right edge
    logo_width = int(target_size * 0.47619047619047616 * 0.56)  # Half of the logo width
    x_offset = ((target_size - new_width) // 2) + logo_width // 2
    y_offset = (target_size - new_height) // 2
    background.paste(resized, (x_offset, y_offset))

    # Add logo - use cropped and rotated preview_image.png for square variant
    add_logo(
        background, position="bottom-left", size=target_size, variant_type="square"
    )

    return background


def add_logo(canvas, position="bottom-left", size=60, variant_type="og"):
    """Adds the logo to the image - different logos for different variants"""
    try:
        if variant_type == "square":
            # For square variant: use preview_image.png, crop to half height, rotate 90°
            logo_paths = [
                "public/preview_image.png",
                "preview_image.png",
                "../public/preview_image.png",
            ]
        else:
            # For OG variant: use preview_image_sq.png as before
            logo_paths = [
                "public/preview_image_sq.png",
                "preview_image_sq.png",
                "src/assets/preview_image_sq.png",
                "../public/preview_image_sq.png",
            ]

        logo_path = None
        for path in logo_paths:
            if os.path.exists(path):
                logo_path = path
                break

        if not logo_path:
            print(f"Warning: Could not find logo file for {variant_type} variant")
            return

        # Open and process the logo
        with Image.open(logo_path) as logo:
            # Convert to RGBA to handle transparency
            if logo.mode != "RGBA":
                logo = logo.convert("RGBA")

            if variant_type == "square":
                # Rotate 90 degrees clockwise
                logo = logo.rotate(90, expand=True)

                # Crop to half height (top half)

                logo = logo.resize(
                    (int(size * 0.47619047619047616), size), Image.Resampling.LANCZOS
                )

                # Crop to the middle 20% of the width
                left = int(logo.width * 0.22)
                right = int(logo.width * 0.78)
                logo = logo.crop((left, 0, right, logo.height))

                canvas.paste(logo, (0, 0), logo)

            else:
                # Resize the logo
                logo = logo.resize((size, size), Image.Resampling.LANCZOS)

                # Calculate position
                padding = 15
                if position == "bottom-left":
                    x = padding
                    y = canvas.height - size - padding
                elif position == "bottom-right":
                    x = canvas.width - size - padding
                    y = canvas.height - size - padding
                elif position == "top-left":
                    x = padding
                    y = padding
                else:  # top-right
                    x = canvas.width - size - padding
                    y = padding

                # Paste the logo
                canvas.paste(logo, (x, y), logo)  # Use logo as mask for transparency

    except Exception as e:
        print(f"Warning: Could not add logo: {e}")


def add_branding(canvas, text, position="bottom-right", size="small"):
    """Adds subtle branding text to the image"""
    try:
        draw = ImageDraw.Draw(canvas)

        # Try to use a nice font, fall back to default if not available
        try:
            font_size = 16 if size == "small" else 24
            font = ImageFont.truetype("arial.ttf", font_size)
        except:
            font = ImageFont.load_default()

        # Get text size
        bbox = draw.textbbox((0, 0), text, font=font)
        text_width = bbox[2] - bbox[0]
        text_height = bbox[3] - bbox[1]

        # Calculate position
        padding = 15  # Increased padding to account for logo
        if position == "bottom-right":
            x = canvas.width - text_width - padding
            y = canvas.height - text_height - padding
        elif position == "bottom-left":
            x = padding + 70  # Extra space to avoid logo
            y = canvas.height - text_height - padding
        else:
            x = padding
            y = padding

        # Draw text with shadow for better visibility
        shadow_offset = 1
        draw.text(
            (x + shadow_offset, y + shadow_offset), text, font=font, fill=(0, 0, 0, 128)
        )
        draw.text((x, y), text, font=font, fill=(255, 255, 255, 200))

    except Exception as e:
        print(f"Warning: Could not add branding: {e}")


def create_blurred_background(img, target_width, target_height):
    """Creates a blurred, scaled version of the image to use as background"""
    from PIL import ImageFilter

    # Calculate how to scale the image to fill the entire target area
    img_ratio = img.width / img.height
    target_ratio = target_width / target_height

    if img_ratio > target_ratio:
        # Image is wider - scale by height to fill
        scale = target_height / img.height
        new_width = int(img.width * scale)
        new_height = target_height
    else:
        # Image is taller - scale by width to fill
        scale = target_width / img.width
        new_width = target_width
        new_height = int(img.height * scale)

    # Resize to fill the background
    background = img.resize((new_width, new_height), Image.Resampling.LANCZOS)

    # If the background is larger than target, crop from center
    if new_width > target_width or new_height > target_height:
        left = (new_width - target_width) // 2
        top = (new_height - target_height) // 2
        right = left + target_width
        bottom = top + target_height
        background = background.crop((left, top, right, bottom))

    # Apply blur effect
    background = background.filter(ImageFilter.GaussianBlur(radius=15))

    # Darken the background slightly to make the main image pop
    from PIL import ImageEnhance

    enhancer = ImageEnhance.Brightness(background)
    background = enhancer.enhance(0.3)  # Make it 30% as bright (70% darker)

    return background


def sync_posters(
    snapshot_path, manifest_path, variants_dir, keep_days=POSTER_KEEP_DAYS
):
    """
    Keeps the poster variants in step with the snapshot.

    The manifest remembers, per slug, which poster URL the variants were made from and
    when the movie was last in the snapshot. Variants are rebuilt only when the URL
    changed (new movie, or the cinema replaced a placeholder with the real poster) and
    deleted when the movie has been gone for more than keep_days days.
    """
    today = date.today()
    variants_path = Path(variants_dir)
    manifest_file = Path(manifest_path)
    manifest = (
        json.loads(manifest_file.read_text(encoding="utf-8"))
        if manifest_file.exists()
        else {}
    )

    # Variants without a manifest entry (first run): start their countdown today.
    og_dir = variants_path / "og"
    if og_dir.exists():
        for file in og_dir.glob("*.png"):
            manifest.setdefault(
                file.stem, {"url": None, "lastSeen": today.isoformat()}
            )

    movies = json.loads(Path(snapshot_path).read_text(encoding="utf-8"))["movies"]
    for movie in movies:
        slug = movie["slug"]
        poster_url = movie.get("posterUrl")
        if not poster_url:
            continue

        clean_url = poster_url.split("?")[0]
        entry = manifest.get(slug)
        has_variants = (variants_path / "og" / f"{slug}.png").exists() and (
            variants_path / "square" / f"{slug}.png"
        ).exists()
        if entry and entry["url"] == clean_url and has_variants:
            # Refresh weekly, not daily, so the manifest does not change on every run.
            age = (today - date.fromisoformat(entry["lastSeen"])).days
            if age >= POSTER_REFRESH_DAYS:
                entry["lastSeen"] = today.isoformat()
            continue

        extension = os.path.splitext(urlparse(clean_url).path)[1] or ".jpg"
        print(f"Downloading poster for: {slug}")
        with tempfile.TemporaryDirectory() as tmp_dir:
            original = os.path.join(tmp_dir, f"{slug}{extension}")
            done = download_poster(clean_url, original) and create_poster_variants(
                original, slug, variants_dir
            )
        if done:
            manifest[slug] = {"url": clean_url, "lastSeen": today.isoformat()}
        elif entry:
            entry["lastSeen"] = today.isoformat()  # keep the old variants, retry next run
        time.sleep(0.5)  # be nice to the server

    for slug, entry in list(manifest.items()):
        age = (today - date.fromisoformat(entry["lastSeen"])).days
        if age > keep_days:
            for kind in ("og", "square"):
                (variants_path / kind / f"{slug}.png").unlink(missing_ok=True)
            del manifest[slug]
            print(f"Removed {slug}: not shown for {age} days")

    manifest_file.write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    sync_posters(
        Path("src/data/snapshot.json"),
        Path("src/data/poster-manifest.json"),
        Path("public/poster-variants"),
    )