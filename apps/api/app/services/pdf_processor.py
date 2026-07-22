import fitz  # PyMuPDF
import os
import hashlib
from typing import List, Dict, Any
import numpy as np

# Try importing SentenceTransformer for local embeddings
try:
    from sentence_transformers import SentenceTransformer
    EMBEDDING_MODEL = SentenceTransformer("all-MiniLM-L6-v2")
    HAS_SENTENCE_TRANSFORMERS = True
except Exception as e:
    print(f"WARNING: sentence-transformers could not be loaded ({e}). Using mock embeddings fallback.")
    EMBEDDING_MODEL = None
    HAS_SENTENCE_TRANSFORMERS = False

class PDFProcessor:
    @staticmethod
    def extract_text_and_pages(file_path: str) -> Dict[str, Any]:
        """Extract text from PDF file and returns list of page texts and total page count."""
        doc = fitz.open(file_path)
        pages_text = []
        for page_num in range(len(doc)):
            page = doc.load_page(page_num)
            pages_text.append(page.get_text())
        return {
            "page_count": len(doc),
            "pages": pages_text,
            "full_text": "\n".join(pages_text)
        }

    @staticmethod
    def extract_text_from_bytes(pdf_bytes: bytes) -> Dict[str, Any]:
        """Extract text directly from in-memory PDF bytes."""
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        pages_text = []
        for page_num in range(len(doc)):
            page = doc.load_page(page_num)
            pages_text.append(page.get_text())
        return {
            "page_count": len(doc),
            "pages": pages_text,
            "full_text": "\n".join(pages_text)
        }

    @staticmethod
    def chunk_text(text: str, chunk_size: int = 1000, chunk_overlap: int = 200) -> List[str]:
        """Split text into overlapping chunks."""
        chunks = []
        if not text:
            return chunks
            
        start = 0
        text_len = len(text)
        
        while start < text_len:
            end = min(start + chunk_size, text_len)
            chunk = text[start:end]
            chunks.append(chunk)
            if end == text_len:
                break
            start += chunk_size - chunk_overlap
            
        return chunks

    @staticmethod
    def generate_embeddings(chunks: List[str]) -> List[List[float]]:
        """Generate vector embeddings for a list of text chunks."""
        if not chunks:
            return []
            
        if HAS_SENTENCE_TRANSFORMERS and EMBEDDING_MODEL:
            try:
                # Convert to numpy array, then to list of floats
                embeddings = EMBEDDING_MODEL.encode(chunks)
                return [emb.tolist() for emb in embeddings]
            except Exception as e:
                print(f"Error generating sentence-transformer embeddings: {e}. Falling back to mock embeddings.")
                
        # Robust fallback: Generate deterministic mock embeddings (384 dimensions) using hashlib
        mock_embeddings = []
        for chunk in chunks:
            # We seed the random generator with the hash of the chunk to make it deterministic
            hash_val = hashlib.sha256(chunk.encode("utf-8")).hexdigest()
            # Generate 384 pseudo-random floats between -1 and 1
            state = np.random.RandomState(int(hash_val[:8], 16))
            emb = state.uniform(-1.0, 1.0, 384).tolist()
            mock_embeddings.append(emb)
            
        return mock_embeddings
