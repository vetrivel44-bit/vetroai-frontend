import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Maximize2, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { isLikelyImageUrl } from '../../lib/searchGrounding';
import { useFullscreenView, onPage } from '../../lib/fullscreenView';
import '../../styles/StructuredResponse.css';

const ImageGallery = ({ query, images = [], delay = 0 }) => {
  const [selectedImage, setSelectedImage] = useState(null);
  // Pictures that failed to load (blocked hotlinks, dead links) are dropped
  // rather than left as blank cards.
  const [failed, setFailed] = useState(() => new Set());
  // Shown only once loaded: until then a card is an empty frame, never the
  // browser's broken-picture icon.
  const [loaded, setLoaded] = useState(() => new Set());
  // Full screen over the whole page (lib/fullscreenView.js): ✕, a tap
  // outside, Escape or Back close it.
  useFullscreenView(Boolean(selectedImage), () => setSelectedImage(null));

  // Only real image links: a gallery of web pages showed as blank pictures.
  // Random placeholder photos used to stand in for an empty gallery; now an
  // empty gallery isn't shown at all.
  const galleryImages = (Array.isArray(images) ? images : [])
    .filter((img) => img && isLikelyImageUrl(img.url) && !failed.has(img.url));
  if (galleryImages.length === 0) return null;

  const drop = (url) => setFailed((prev) => new Set(prev).add(url));
  const show = (url) => setLoaded((prev) => new Set(prev).add(url));

  return (
    <motion.div 
      className="structured-gallery-wrapper"
      // Thumbnails open full screen; they need no Download/Share bar of
      // their own (rich-output-tools.js), which only got clipped in them.
      data-no-image-tools=""
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8, delay }}
    >
      <div className="gallery-header">
        <ImageIcon size={16} className="gallery-icon" />
        <span>Visual Reference: {query}</span>
      </div>

      <div className="gallery-scroll-container">
        {galleryImages.map((img, idx) => (
          <motion.div 
            key={img.url}
            className="gallery-card"
            whileHover={{ y: -5 }}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: delay + (idx * 0.1) }}
            onClick={() => setSelectedImage(img)}
          >
            <div className="gallery-image-container">
              <img
                src={img.url}
                alt={img.caption}
                loading="lazy"
                referrerPolicy="no-referrer"
                style={{ opacity: loaded.has(img.url) ? 1 : 0, transition: "opacity .3s ease" }}
                onError={() => drop(img.url)}
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                  // A 1×1 tracker or a tiny icon isn't a photo.
                  if (!w || w < 60 || h < 60) drop(img.url); else show(img.url);
                }}
              />
              <div className="gallery-overlay">
                <Maximize2 size={20} />
              </div>
            </div>
            {img.caption && <div className="gallery-caption">{img.caption}</div>}
          </motion.div>
        ))}
      </div>

      {onPage(
        <AnimatePresence>
          {selectedImage && (
            <motion.div
              className="gallery-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={selectedImage.caption || "Photo"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedImage(null)}
            >
              <button type="button" className="lightbox-close" onClick={() => setSelectedImage(null)} aria-label="Close photo" title="Close">
                <X size={22} />
              </button>
              <motion.div
                className="lightbox-content"
                initial={{ scale: 0.96, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.96, opacity: 0 }}
              >
                <img src={selectedImage.url} alt={selectedImage.caption || ""} referrerPolicy="no-referrer" onClick={(e) => e.stopPropagation()} />
                <div className="lightbox-footer" onClick={(e) => e.stopPropagation()}>
                  {selectedImage.caption && <p className="lightbox-caption">{selectedImage.caption}</p>}
                  <a href={selectedImage.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={15} />
                    View original
                  </a>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </motion.div>
  );
};

export default ImageGallery;
