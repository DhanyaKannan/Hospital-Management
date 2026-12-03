import React from 'react';
import './Loader.css';

const Loader = ({ text = 'Loading...', fullPage = false, variant = 'spinner', rows = 4 }) => {
  if (variant === 'skeleton') {
    return (
      <div className="skeleton-stack" aria-busy="true" aria-label={text}>
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="skeleton-box skeleton-row" />
        ))}
      </div>
    );
  }

  return (
    <div className={`loader-wrap ${fullPage ? 'loader-fullpage' : ''}`} role="status">
      <div className="loader-spinner" />
      {text && <span className="loader-text">{text}</span>}
    </div>
  );
};

export default Loader;
