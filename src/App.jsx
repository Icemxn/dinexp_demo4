import React, { useEffect, useMemo, useRef, useState } from 'react';
import '@google/model-viewer';
import { FALLBACK_DATA } from './data/fallbackData';

const SHEET_URL = 'https://script.google.com/macros/s/AKfycbxEh4SumzkoJSaLmHAOldgAoSeko-leYAtF9LJjVj6Z0tkd_vIh0B9ZbEwtUcw9tCWj/exec';
const CACHE_KEY = 'menu_rows_cache_v1';
const CACHE_TTL_MS = 60 * 60 * 1000;
const SWIPE_THRESHOLD = 50;

const RESTAURANT_INFO = {
  name: 'DineXP Kitchen',
  tagline: 'Modern fusion cuisine',
  estYear: '2024',
  logoUrl: ''
};

function parseYes(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .match(/^(yes|true|1)$/);
}

function normalizeText(value) {
  return String(value ?? '').trim();
}

function normalizeRows(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload && Array.isArray(payload.rows)) {
    return payload.rows;
  }
  if (payload && Array.isArray(payload.data)) {
    return payload.data;
  }
  return [];
}

function mapRowToDish(row, index) {
  const name = normalizeText(row['Dish Name']);
  const category = normalizeText(row.Category) || 'Menu';
  const price1 = normalizeText(row.Price1 || row['Price 1']);
  const price2 = normalizeText(row.Price2 || row['Price 2']);
  const price3 = normalizeText(row.Price3 || row['Price 3']);
  const glbUrl = normalizeText(row['3d model'] || row['3D model']);

  return {
    id: `${name || 'dish'}-${category}-${index}`,
    name: name || `Dish ${index + 1}`,
    category,
    description: normalizeText(row.Description),
    image: normalizeText(row.Image),
    glbUrl,
    hasModel: glbUrl !== '' && glbUrl.toLowerCase() !== 'sampleurl',
    veg: !!parseYes(row.Veg),
    spicy: !!parseYes(row.Spicy),
    chefSpecial: !!parseYes(row['Chef Special']),
    rawPrice: [price1, price2, price3].filter(Boolean).join(' ')
  };
}

function groupByCategory(rows) {
  const grouped = new Map();
  const order = [];

  rows.forEach((row, index) => {
    const dish = mapRowToDish(row, index);
    if (!grouped.has(dish.category)) {
      grouped.set(dish.category, []);
      order.push(dish.category);
    }
    grouped.get(dish.category).push(dish);
  });

  return { grouped, order };
}

function categoryThumb(map, category) {
  const dishes = map.get(category) || [];
  return dishes.find((dish) => dish.image)?.image || '';
}

function priceWithoutSymbol(rawPrice) {
  const price = normalizeText(rawPrice);
  if (!price) {
    return 'On request';
  }
  return price.replace(/^[₹$€£]\s*/, '') || 'On request';
}

function DishModelViewer({ modelUrl, dishName, posterUrl, isActive }) {
  const viewerRef = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    if (!isActive || !modelUrl || !viewerRef.current) {
      return undefined;
    }

    setStatus('loading');
    const viewer = viewerRef.current;
    let loadTimeout = null;

    const onLoad = () => {
      setStatus('ready');
      if (loadTimeout) {
        window.clearTimeout(loadTimeout);
        loadTimeout = null;
      }
    };

    const onError = () => {
      setStatus('error');
      if (loadTimeout) {
        window.clearTimeout(loadTimeout);
        loadTimeout = null;
      }
    };

    viewer.addEventListener('load', onLoad);
    viewer.addEventListener('error', onError);

    loadTimeout = window.setTimeout(() => {
      setStatus((current) => (current === 'ready' ? current : 'error'));
    }, 9000);

    return () => {
      viewer.removeEventListener('load', onLoad);
      viewer.removeEventListener('error', onError);
      if (loadTimeout) {
        window.clearTimeout(loadTimeout);
      }
    };
  }, [isActive, modelUrl]);

  if (!isActive) {
    return <div className="model-standby" aria-hidden="true" />;
  }

  if (status === 'error' && posterUrl) {
    return (
      <div className="model-canvas-wrap">
        <img src={posterUrl} alt={dishName} className="carousel-image" />
        <span className="photo-pill">Photo</span>
      </div>
    );
  }

  return (
    <div className="model-canvas-wrap">
      <model-viewer
        ref={viewerRef}
        key={modelUrl}
        className="model-viewer-el"
        style={{ width: '100%', height: '100%' }}
        src={modelUrl}
        poster={posterUrl || undefined}
        alt={`${dishName} 3D model`}
        camera-controls=""
        touch-action="pan-y"
        interaction-prompt="none"
        loading="eager"
        reveal="auto"
        environment-image="neutral"
        exposure="1"
        shadow-intensity="0"
      />
      {status === 'loading' && <div className="model-status">Loading 3D...</div>}
      {status === 'error' && <div className="model-status">Could not load 3D model</div>}
    </div>
  );
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 20.7l-1.1-1C5.2 14.6 2 11.7 2 8.1 2 5.2 4.2 3 7.1 3c1.7 0 3.3.8 4.3 2.1C12.5 3.8 14.1 3 15.8 3 18.8 3 21 5.2 21 8.1c0 3.6-3.2 6.5-8.9 11.6l-.1 1z" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 3h12v18l-6-3.6L6 21V3z" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

export default function App() {
  const [isLoading, setIsLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [dishesByCategory, setDishesByCategory] = useState(new Map());
  const [activeCategory, setActiveCategory] = useState('');
  const [postDish, setPostDish] = useState(null);
  const [postOpen, setPostOpen] = useState(false);
  const [postClosing, setPostClosing] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [pressedTile, setPressedTile] = useState('');

  const sectionRefs = useRef(new Map());
  const highlightRef = useRef(null);
  const lockSpyUntilRef = useRef(0);
  const touchStartX = useRef(0);
  const mouseStartX = useRef(0);

  useEffect(() => {
    async function initMenu() {
      let rows = [];
      setIsLoading(true);

      try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        const cachedRows = normalizeRows(cached?.rows);
        if (cached && cachedRows.length > 0 && Date.now() - cached.ts < CACHE_TTL_MS) {
          rows = cachedRows;
        }
      } catch {
        rows = [];
      }

      if (rows.length === 0 && SHEET_URL) {
        try {
          const response = await fetch(SHEET_URL);
          if (!response.ok) {
            throw new Error(`Failed response: ${response.status}`);
          }
          rows = normalizeRows(await response.json());
          if (rows.length > 0) {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), rows }));
          }
        } catch {
          rows = FALLBACK_DATA;
        }
      }

      if (rows.length === 0) {
        rows = FALLBACK_DATA;
      }

      const grouped = groupByCategory(rows);
      setCategories(grouped.order);
      setDishesByCategory(grouped.grouped);
      setActiveCategory(grouped.order[0] || '');
      setIsLoading(false);
    }

    initMenu();
  }, []);

  useEffect(() => {
    if (isLoading || categories.length === 0) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < lockSpyUntilRef.current) {
          return;
        }
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        const top = visible[0]?.target?.dataset?.category;
        if (top) {
          setActiveCategory(top);
        }
      },
      {
        root: null,
        rootMargin: '-22% 0px -65% 0px',
        threshold: [0.1, 0.2, 0.35, 0.5, 0.7]
      }
    );

    categories.forEach((category) => {
      const node = sectionRefs.current.get(category);
      if (node) {
        observer.observe(node);
      }
    });

    return () => observer.disconnect();
  }, [categories, isLoading]);

  useEffect(() => {
    const locked = postOpen || postClosing;
    if (!locked) {
      document.body.style.overflow = '';
      return undefined;
    }

    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [postOpen, postClosing]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && (postOpen || postClosing)) {
        setPostOpen(false);
        setPostClosing(true);
        window.setTimeout(() => {
          setPostDish(null);
          setPostClosing(false);
          setActiveSlide(0);
        }, 290);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [postOpen, postClosing]);

  const stats = useMemo(() => {
    const dishCount = categories.reduce((sum, category) => sum + (dishesByCategory.get(category)?.length || 0), 0);
    return {
      dishCount,
      categoryCount: categories.length,
      estYear: RESTAURANT_INFO.estYear
    };
  }, [categories, dishesByCategory]);

  function scrollToCategory(category) {
    const target = sectionRefs.current.get(category);
    if (!target) {
      return;
    }

    lockSpyUntilRef.current = Date.now() + 900;
    setActiveCategory(category);
    const navHeight = highlightRef.current?.offsetHeight || 0;
    const y = target.getBoundingClientRect().top + window.scrollY - navHeight - 6;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }

  function openPost(dish) {
    setActiveSlide(0);
    setPostDish(dish);
    setPostClosing(false);
    requestAnimationFrame(() => {
      setPostOpen(true);
    });
  }

  function closePost() {
    if (!postDish) {
      return;
    }
    setPostOpen(false);
    setPostClosing(true);
    window.setTimeout(() => {
      setPostDish(null);
      setPostClosing(false);
      setActiveSlide(0);
    }, 290);
  }

  function handleTileTap(dish) {
    setPressedTile(dish.id);
    window.setTimeout(() => {
      setPressedTile('');
      openPost(dish);
    }, 90);
  }

  function onCarouselTouchStart(event) {
    touchStartX.current = event.changedTouches[0]?.clientX || 0;
  }

  function onCarouselTouchEnd(event) {
    const endX = event.changedTouches[0]?.clientX || 0;
    const delta = endX - touchStartX.current;

    if (Math.abs(delta) < SWIPE_THRESHOLD) {
      return;
    }

    if (delta < 0) {
      setActiveSlide((current) => Math.min(1, current + 1));
    } else {
      setActiveSlide((current) => Math.max(0, current - 1));
    }
  }

  function onCarouselMouseDown(event) {
    mouseStartX.current = event.clientX || 0;
  }

  function onCarouselMouseUp(event) {
    const endX = event.clientX || 0;
    const delta = endX - mouseStartX.current;

    if (Math.abs(delta) < SWIPE_THRESHOLD) {
      return;
    }

    if (delta < 0) {
      setActiveSlide((current) => Math.min(1, current + 1));
    } else {
      setActiveSlide((current) => Math.max(0, current - 1));
    }
  }

  return (
    <div className="page-root">
      <div className="app-frame">
        <header className="profile-header" aria-label="Restaurant profile">
          <div className="profile-top-row">
            <div className="logo-circle" aria-hidden="true">
              {RESTAURANT_INFO.logoUrl ? (
                <img src={RESTAURANT_INFO.logoUrl} alt="Restaurant logo" />
              ) : (
                <span>{RESTAURANT_INFO.name.slice(0, 2).toUpperCase()}</span>
              )}
            </div>

            <div className="stats-row">
              <div className="stat-block">
                <p className="stat-value">{stats.dishCount}</p>
                <p className="stat-label">Dishes</p>
              </div>
              <div className="stat-block">
                <p className="stat-value">{stats.categoryCount}</p>
                <p className="stat-label">Categories</p>
              </div>
              <div className="stat-block">
                <p className="stat-value">{stats.estYear}</p>
                <p className="stat-label">Est.</p>
              </div>
            </div>
          </div>

          <div className="profile-meta">
            <p className="restaurant-name">{RESTAURANT_INFO.name}</p>
            <p className="restaurant-tagline">{RESTAURANT_INFO.tagline}</p>
          </div>
        </header>

        <nav className="highlights" ref={highlightRef} aria-label="Category highlights">
          <div className="highlights-row">
            {categories.map((category) => {
              const thumb = categoryThumb(dishesByCategory, category);
              const active = activeCategory === category;

              return (
                <button key={category} type="button" className="highlight-item" onClick={() => scrollToCategory(category)}>
                  <span className={`highlight-circle ${active ? 'active' : ''}`}>
                    {thumb ? <img src={thumb} alt={category} loading="lazy" /> : <span className="placeholder-letter">{category[0]}</span>}
                  </span>
                  <span className={`highlight-label ${active ? 'active' : ''}`}>{category}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <main>
          {isLoading && <p className="loading-state">Loading menu...</p>}

          {!isLoading &&
            categories.map((category) => {
              const dishes = dishesByCategory.get(category) || [];
              return (
                <section
                  key={category}
                  className="menu-category"
                  data-category={category}
                  ref={(node) => {
                    if (node) {
                      sectionRefs.current.set(category, node);
                    }
                  }}
                >
                  <h2 className="section-label">{category}</h2>
                  <div className="photo-grid" aria-label={`${category} dishes`}>
                    {dishes.map((dish) => (
                      <button
                        key={dish.id}
                        type="button"
                        className={`grid-tile ${pressedTile === dish.id ? 'pressed' : ''}`}
                        onClick={() => handleTileTap(dish)}
                        aria-label={`Open ${dish.name}`}
                      >
                        {dish.image ? <img src={dish.image} alt={dish.name} loading="lazy" /> : <span className="tile-fallback">{dish.name[0]}</span>}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
        </main>
      </div>

      {postDish && (
        <div className={`post-view ${postOpen ? 'open' : ''} ${postClosing ? 'closing' : ''}`}>
          <div className="post-view-frame">
            <div className="post-topbar">
              <button type="button" className="back-btn" onClick={closePost} aria-label="Back to menu">
                &lt;
              </button>
              <p className="post-title">{RESTAURANT_INFO.name}</p>
              <span className="topbar-spacer" aria-hidden="true" />
            </div>

            <div className="post-carousel-wrap">
              <div
                className="carousel-viewport"
                onTouchStart={onCarouselTouchStart}
                onTouchEnd={onCarouselTouchEnd}
                onMouseDown={onCarouselMouseDown}
                onMouseUp={onCarouselMouseUp}
                aria-label="Dish media carousel"
              >
                <div className={`carousel-layer image-layer ${activeSlide === 0 ? 'active' : 'inactive-left'}`}>
                  {postDish.image ? <img src={postDish.image} alt={postDish.name} className="carousel-image" /> : <div className="media-empty">No photo</div>}
                  {postDish.hasModel && <span className="swipe-hint">Swipe for 3D</span>}
                </div>

                <div className={`carousel-layer model-layer ${activeSlide === 1 ? 'active' : 'inactive-right'}`}>
                  {postDish.hasModel ? (
                    <DishModelViewer
                      modelUrl={postDish.glbUrl}
                      dishName={postDish.name}
                      posterUrl={postDish.image}
                      isActive={activeSlide === 1}
                    />
                  ) : postDish.image ? (
                    <>
                      <img src={postDish.image} alt={postDish.name} className="carousel-image" />
                      <span className="photo-pill">Photo</span>
                    </>
                  ) : (
                    <div className="media-empty">No media</div>
                  )}
                </div>
              </div>

              <div className="carousel-nav">
                <button
                  type="button"
                  className="carousel-arrow"
                  onClick={() => setActiveSlide((current) => Math.max(0, current - 1))}
                  aria-label="Previous media"
                >
                  &lt;
                </button>

                <div className="dots">
                  <button
                    type="button"
                    className={`dot ${activeSlide === 0 ? 'active' : ''}`}
                    onClick={() => setActiveSlide(0)}
                    aria-label="Show dish photo"
                  />
                  <button
                    type="button"
                    className={`dot ${activeSlide === 1 ? 'active' : ''}`}
                    onClick={() => setActiveSlide(1)}
                    aria-label="Show 3D slide"
                  />
                </div>

                <button
                  type="button"
                  className="carousel-arrow"
                  onClick={() => setActiveSlide((current) => Math.min(1, current + 1))}
                  aria-label="Next media"
                >
                  &gt;
                </button>
              </div>
            </div>

            <div className="action-row" aria-hidden="true">
              <HeartIcon />
              <BookmarkIcon />
              <ShareIcon />
            </div>

            <div className="caption-area">
              <p className="caption-headline">
                <span className="caption-restaurant">{RESTAURANT_INFO.name}</span> <span>{postDish.name}</span>
              </p>
              {postDish.description && <p className="caption-description">{postDish.description}</p>}
              <p className="caption-price">₹ {priceWithoutSymbol(postDish.rawPrice)}</p>

              {(postDish.veg || postDish.spicy || postDish.chefSpecial) && (
                <p className="caption-tags">
                  {[postDish.veg ? 'Veg' : '', postDish.spicy ? 'Spicy' : '', postDish.chefSpecial ? "Chef's Special" : '']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}

              <div className="caption-separator" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
