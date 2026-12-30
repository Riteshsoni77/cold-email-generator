import React, { useState } from 'react';
import axios from 'axios';
import './App.css'; // Import the CSS file below

function App() {
  const [url, setUrl] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleGenerate = async () => {
    if (!url) return alert("Please paste a URL first");

    setLoading(true);
    setError(null);
    setEmail('');

    try {
      const response = await axios.get(`http://localhost:3000/generate-email`, {
        params: { url: url }
      });

      if (response.data.success) {
        setEmail(response.data.email);
      } else {
        setError(response.data.error || "Could not generate email.");
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message;
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(email);
    alert("Copied to clipboard!");
  };

  return (
    <div className="app-container">
      <div className="card">
        <header>
          <h1>AI Cold Emailer</h1>
          <p>Paste a job URL to generate a personalized cold email in seconds.</p>
        </header>

        <div className="input-group">
          <label>Job URL</label>
          <input
            type="text"
            placeholder="https://careers.cognizant.com/..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="input-field"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={loading}
          className={`btn ${loading ? 'btn--loading' : ''}`}
        >
          {loading ? 'Processing...' : 'Generate Email'}
        </button>

        {error && (
          <div className="error-message">
            {error}
          </div>
        )}

        {email && (
          <div className="result-container">
            <div className="result-header">
              <h3>Generated Email:</h3>
              <button className="copy-btn" onClick={copyToClipboard}>
                Copy
              </button>
            </div>
            <div className="email-content">
              {email}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;