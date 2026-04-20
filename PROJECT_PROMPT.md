# Project Prompt: Product Management & Catalog System

## Project Overview
This is a comprehensive React-based product management and catalog application designed for an e-commerce context. It facilitates product cataloging, variant management (with automatic combination generation), order management, and user profile handling.

## Tech Stack
- **Framework:** React 19 (Vite)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (v4)
- **Backend/Database:** Firebase (Firestore, Auth)
- **Animations:** Framer Motion
- **Icons:** Lucide React
- **Payment Integration:** PayPal React JS SDK
- **Server:** Express (for API routes)

## Key Features
- **Admin Dashboard:**
  - Product management (CRUD, variant mixing, price/stock management for combinations).
  - Order tracking and status updates.
- **Client Interface:**
  - Product catalog browsing.
  - Shopping cart with variant selection.
  - Order history and profile management.
  - Real-time notifications for order status updates.
- **Product Modal:**
  - Advanced modal for creating/editing products.
  - Variant mixing engine to generate combinations based on variant options.
  - Responsive layout with mobile-first bottom-aligned modal design.
  - Robust scroll management (fixed body scroll, internal modal scroll).

## Data Models (from `src/types.ts`)
- `Product`: Main entity for catalog items.
- `ProductVariant` & `ProductCombination`: Structures for handling complex product variants and their specific pricing/stock.
- `Order`: Represents customer orders.
- `UserProfile`: Manages client data and roles (client/admin).
- `Notification`: Handles order-related alerts.

## Critical UI/UX Patterns
- **Modal Behavior:**
  - Uses `AnimatePresence` and `motion.div` for transitions.
  - Implements robust body scroll locking to prevent background scrolling.
  - Mobile-optimized layout (bottom-aligned).
  - Fixed "Mix Variants" button in the footer for accessibility.
- **Scrollbar Styling:** Custom scrollbar styling in `index.css` for better visibility.

## Development Guidelines
- **Maintainability:** Keep component logic clean and modular.
- **Responsiveness:** Always design mobile-first using Tailwind utility classes.
- **Security:** Ensure Firestore rules are secure (least privilege, data validation).
- **Performance:** Use `onSnapshot` for real-time data updates.
- **Error Handling:** Use `handleFirestoreError` for consistent error reporting in Firestore operations.
