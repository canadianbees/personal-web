from PIL import Image, ImageOps
from pillow_heif import register_heif_opener
import io

register_heif_opener()

MAX_FULL_PX = 2400   # max dimension for full-res output (upscale guard included)
MAX_THUMB_PX = 960   # max dimension for thumbnail

def compress_image(data: bytes):
    image = Image.open(io.BytesIO(data))

    # Bake EXIF orientation into pixel data so rotation survives format conversion.
    # PIL strips EXIF on save, so without this WebP output is sideways for portrait shots.
    image = ImageOps.exif_transpose(image)

    # Upscale guard: only shrink, never enlarge
    if max(image.width, image.height) > MAX_FULL_PX:
        image.thumbnail((MAX_FULL_PX, MAX_FULL_PX), Image.LANCZOS)

    webp_file = io.BytesIO()
    image.save(webp_file, "webp", quality=85, method=6)
    webp_file.seek(0)

    image.thumbnail((MAX_THUMB_PX, MAX_THUMB_PX), Image.LANCZOS)
    thumbnail = io.BytesIO()
    image.save(thumbnail, "webp", quality=70, method=4)
    thumbnail.seek(0)

    return webp_file.read(), thumbnail.read()
