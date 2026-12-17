// 照片存在本地磁盘 DATA_DIR/photos 下，文件名随机、不可猜
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

// 按文件头判断格式，不相信客户端给的 Content-Type
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

const NAME_RE = /^[A-Za-z0-9_-]{16,40}\.(jpg|png|webp)$/;

function createPhotoStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const full = (name) => {
    if (!NAME_RE.test(name)) throw new Error('bad photo name');
    return path.join(dir, name);
  };
  return {
    dir,
    isValidName: (name) => NAME_RE.test(name),
    save(buf, ext) {
      const name = `${crypto.randomBytes(16).toString('base64url')}.${ext}`;
      fs.writeFileSync(full(name), buf);
      return name;
    },
    remove(name) {
      try { fs.unlinkSync(full(name)); } catch (e) { /* 已经不在了 */ }
    },
    path: full
  };
}

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

module.exports = { createPhotoStore, sniff, MAX_IMAGE_BYTES, MIME };
