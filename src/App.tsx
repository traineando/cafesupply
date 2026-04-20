import React, { useState, useEffect } from 'react';
import { 
  ShoppingBag, 
  History, 
  Plus, 
  Minus, 
  Trash2, 
  ChevronRight, 
  Coffee, 
  Package, 
  CheckCircle2, 
  Sparkles,
  Search,
  Menu,
  X,
  Edit3,
  ClipboardList,
  Clock,
  LayoutDashboard,
  CreditCard,
  TrendingUp,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  MoreVertical,
  LogOut,
  User,
  Store,
  Box,
  Heart,
  Save,
  Truck,
  Image as ImageIcon,
  Palette,
  Settings as SettingsIcon,
  MapPin,
  Phone,
  Mail,
  Building2,
  Type,
  Download,
  Bell,
  Info,
  RefreshCw,
  Table
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { PayPalScriptProvider, PayPalButtons } from "@paypal/react-paypal-js";
import { Product, CartItem, Order, UserProfile, VariantType, Notification } from './types';
import { getSmartSuggestions } from './services/geminiService';
import { 
  db, 
  auth, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged,
  signInAnonymously,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword
} from './firebase';
import { 
  collection, 
  addDoc, 
  getDocs, 
  onSnapshot, 
  query, 
  where, 
  doc, 
  updateDoc, 
  deleteDoc, 
  setDoc, 
  getDoc,
  getDocFromServer,
  serverTimestamp,
  orderBy
} from 'firebase/firestore';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null, userContext?: any) {
  const currentUser = userContext || auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo: (currentUser?.providerData || []).map((provider: any) => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      }))
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 w-full max-w-md shadow-2xl space-y-4 text-center">
            <AlertCircle className="mx-auto text-red-500" size={48} />
            <h2 className="text-xl font-bold text-zinc-900">Algo salió mal</h2>
            <p className="text-zinc-500 text-sm">
              Ha ocurrido un error inesperado. Por favor, intenta recargar la página.
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full py-3 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
            >
              Recargar Aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AppWrapper() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

const sanitizeForFirestore = (obj: any): any => {
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForFirestore);
  } else if (obj !== null && typeof obj === 'object' && (Object.getPrototypeOf(obj) === Object.prototype || Object.getPrototypeOf(obj) === null)) {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([_, value]) => value !== undefined && (typeof value !== 'number' || !isNaN(value)))
        .map(([key, value]) => [key, sanitizeForFirestore(value)])
    );
  }
  return obj;
};

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration. ");
    }
    // Skip logging for other errors, as this is simply a connection test.
  }
}
testConnection();

function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [view, setView] = useState<'catalog' | 'history' | 'admin' | 'payments' | 'profile' | 'favorites' | 'notifications'>('catalog');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('Todos');
  
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginView, setLoginView] = useState<'landing' | 'client-login' | 'client-register' | 'admin-login'>('landing');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginCompanyName, setLoginCompanyName] = useState('');
  
  const [adminSubView, setAdminSubView] = useState<'dashboard' | 'products' | 'orders' | 'payments' | 'redesign' | 'variants'>('dashboard');
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);

  useEffect(() => {
    if (isProductModalOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = '100%';
      document.body.style.overflowY = 'scroll';
    } else {
      const scrollY = document.body.style.top;
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflowY = '';
      if (scrollY) {
        window.scrollTo(0, parseInt(scrollY || '0') * -1);
      }
    }
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflowY = '';
    };
  }, [isProductModalOpen]);
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [variantTypes, setVariantTypes] = useState<VariantType[]>([]);
  const [isVariantModalOpen, setIsVariantModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<Partial<VariantType> | null>(null);
  const [selectingProduct, setSelectingProduct] = useState<Product | null>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<any>({
    totalSales: 0,
    pendingOrders: 0,
    pendingPayments: 0,
    productSales: [],
    totalOrders: 0
  });
  const [toasts, setToasts] = useState<{ id: string, message: string, type: 'success' | 'error' }[]>([]);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [addedProduct, setAddedProduct] = useState<Product | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };
  
  const [settings, setSettings] = useState<Record<string, string>>({
    app_name: 'Suministros Hostelería Pro',
    app_description: 'Suministros premium para hostelería, limpieza y alimentación.',
    banner_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&q=80&w=2070',
    hero_title: 'Suministros Profesionales',
    hero_subtitle: 'Calidad profesional para tu negocio. Entrega en 24/48h.',
    shipping_threshold: '30',
    shipping_cost: '2.95'
  });
  const [categories, setCategories] = useState<{id: string, name: string}[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'details' | 'payment' | 'success'>('cart');
  const [checkoutData, setCheckoutData] = useState({
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    deliveryAddress: '',
    billingAddress: '',
    paymentMethod: 'bizum' as 'bizum' | 'transfer' | 'cod' | 'paypal' | 'card'
  });
  const [paypalClientId, setPaypalClientId] = useState<string | null>(null);
  const [paypalMode, setPaypalMode] = useState<string>("sandbox");

  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const threshold = parseFloat(settings.shipping_threshold || '30');
  const shipping = subtotal >= threshold ? 0 : parseFloat(settings.shipping_cost || '2.95');
  const total = subtotal + shipping;

  const finalizeOrder = async (paymentStatus: 'pending' | 'paid' = 'pending') => {
    if (!user) return;
    if (!isOnline) {
      addToast("No se puede realizar el pedido sin conexión a Internet", "error");
      return;
    }
    
    try {
      const orderData = sanitizeForFirestore({
        ...checkoutData,
        items: cart,
        subtotal,
        shipping,
        total,
        status: paymentStatus === 'paid' ? 'processing' : 'payment_pending',
        payment_status: paymentStatus,
        date: new Date().toISOString(),
        uid: user.uid
      });

      await addDoc(collection(db, 'orders'), orderData);
      setCart([]);
      setCheckoutStep('success');
      addToast("¡Pedido realizado con éxito!");
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, 'orders');
      addToast("Error al realizar el pedido", "error");
    }
  };

  useEffect(() => {
    fetch('/api/config/paypal')
      .then(res => res.json())
      .then(data => {
        setPaypalClientId(data.clientId);
        setPaypalMode(data.mode);
        console.log("PayPal Config Loaded:", { 
          clientId: data.clientId ? `${data.clientId.substring(0, 5)}...` : "missing", 
          mode: data.mode 
        });
      })
      .catch(err => console.error("Error fetching PayPal config:", err));
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      if (user) {
        setIsAdmin(user.email === 'workspace@traineando.com');
        
        // Load user profile
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const updatedAt = userData.updatedAt;
            const updatedAtStr = (updatedAt && typeof updatedAt === 'object' && 'toDate' in updatedAt) 
              ? (updatedAt as any).toDate().toISOString() 
              : (updatedAt || new Date().toISOString());

            const completeProfile: UserProfile = {
              uid: user.uid,
              clientName: userData.clientName || user.displayName || '',
              clientEmail: userData.clientEmail || user.email || '',
              clientPhone: userData.clientPhone || '',
              deliveryAddress: userData.deliveryAddress || '',
              billingAddress: userData.billingAddress || '',
              role: userData.role || (user.email === 'workspace@traineando.com' ? 'admin' : 'client'),
              updatedAt: updatedAtStr
            };
            setProfile(completeProfile);
            setCheckoutData(prev => ({
              ...prev,
              clientName: completeProfile.clientName,
              clientEmail: completeProfile.clientEmail,
              clientPhone: completeProfile.clientPhone,
              deliveryAddress: completeProfile.deliveryAddress,
              billingAddress: completeProfile.billingAddress
            }));
          } else {
            // If it's a new user (anonymous or google), we might have a name from the login screen
            const initialProfile: UserProfile = {
              uid: user.uid,
              clientName: user.displayName || '',
              clientEmail: user.email || '',
              role: user.email === 'workspace@traineando.com' ? 'admin' : 'client',
              updatedAt: new Date().toISOString()
            };
            setProfile(initialProfile);
            setCheckoutData(prev => ({
              ...prev,
              clientName: initialProfile.clientName,
              clientEmail: initialProfile.clientEmail
            }));
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, `users/${user.uid}`, user);
        } finally {
          setIsAuthReady(true);
        }
      } else {
        setIsAdmin(false);
        setProfile(null);
        setIsAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;

    // Real-time listeners
    const unsubProducts = onSnapshot(collection(db, 'products'), (snapshot) => {
      const p = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
      setProducts(p);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'products');
    });

    const unsubSettings = onSnapshot(collection(db, 'settings'), (snapshot) => {
      const s: Record<string, string> = {};
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        s[doc.id] = data.value;
      });
      if (Object.keys(s).length > 0) {
        setSettings(prev => ({ ...prev, ...s }));
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'settings');
    });

    const unsubCategories = onSnapshot(collection(db, 'categories'), (snapshot) => {
      const c = snapshot.docs.map(doc => ({ id: doc.id, name: doc.data().name }));
      setCategories(c);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'categories');
    });

    const unsubVariantTypes = onSnapshot(collection(db, 'variantTypes'), (snapshot) => {
      const v = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as VariantType));
      setVariantTypes(v);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'variantTypes');
    });

    const ordersQuery = isAdmin 
      ? query(collection(db, 'orders'), orderBy('date', 'desc'))
      : query(collection(db, 'orders'), where('uid', '==', user.uid), orderBy('date', 'desc'));
    
    const unsubOrders = onSnapshot(ordersQuery, (snapshot) => {
      const o = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
      setOrders(o);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'orders');
    });

    const unsubFavorites = onSnapshot(query(collection(db, 'favorites'), where('uid', '==', user.uid)), (snapshot) => {
      const f = snapshot.docs.map(doc => doc.data().productId as string);
      setFavorites(f);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'favorites');
    });

    const notificationsQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubNotifications = onSnapshot(notificationsQuery, (snapshot) => {
      const n = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Notification));
      setNotifications(n);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'notifications');
    });

    return () => {
      unsubProducts();
      unsubSettings();
      unsubCategories();
      unsubVariantTypes();
      unsubOrders();
      unsubFavorites();
      unsubNotifications();
    };
  }, [isAuthReady, user, isAdmin]);

  useEffect(() => {
    if (!isAuthReady || !isAdmin) return;

    const seedIfEmpty = async () => {
      // Seed Categories
      const catSnap = await getDocs(collection(db, 'categories'));
      const existingCats = catSnap.docs.map(d => d.data().name);
      const newCats = [
        'Frutos Secos y Snacks', 
        'Panadería y Picos', 
        'Ibéricos y Embutidos', 
        'Envases y Vajilla', 
        'Limpieza y Consumibles'
      ];
      
      for (const name of newCats) {
        if (!existingCats.includes(name)) {
          await addDoc(collection(db, 'categories'), { name });
        }
      }

      // Seed Products
      const prodSnap = await getDocs(collection(db, 'products'));
      const existingProds = prodSnap.docs.map(d => d.data().name);
      
      const seedProducts = [
        { 
          name: 'Pipas de Girasol Tostadas', 
          category: 'Frutos Secos y Snacks', 
          price: 7.65, 
          unit: 'Caja 12 uds', 
          description: 'Cajas expositoras de pipas de girasol [1, 6].',
          variants: [{ name: 'Aguasal', price: 7.65 }, { name: 'Sal Tostado', price: 7.65 }, { name: 'León', price: 7.65 }]
        },
        { 
          name: 'Cacahuete Cáscara Tostado Aroma', 
          category: 'Frutos Secos y Snacks', 
          price: 4.73, 
          unit: 'Bolsa 1450g', 
          description: 'Cacahuetes tostados con cáscara [1, 6].' 
        },
        { 
          name: 'Torrezno BBQ F3', 
          category: 'Frutos Secos y Snacks', 
          price: 37.50, 
          unit: 'Caja 20 uds', 
          description: 'Torreznos crujientes sabor barbacoa en formato caja [6, 7].' 
        },
        { 
          name: 'Patatas Fritas 70g', 
          category: 'Frutos Secos y Snacks', 
          price: 8.10, 
          unit: 'Caja 15 bolsas', 
          description: 'Cajas de patatas fritas en formato individual [5, 8].',
          variants: [{ name: 'Lisa Sal', price: 8.10 }, { name: 'Ondulada Jamón', price: 8.10 }, { name: 'Ondulada Campesina', price: 8.10 }]
        },
        { 
          name: 'Patatas Fritas Lisa Sal Individual 900g', 
          category: 'Frutos Secos y Snacks', 
          price: 20.48, 
          unit: 'Caja 3 bolsas', 
          description: 'Patatas fritas clásicas en formato de bolsa grande [9].' 
        },
        { 
          name: 'Rosquillas de Pan 220g', 
          category: 'Panadería y Picos', 
          price: 9.90, 
          unit: 'Caja 12 bolsas', 
          description: 'Rosquillas tradicionales de panadería [5, 10].',
          variants: [{ name: 'Normal', price: 9.90 }, { name: 'Integral', price: 9.90 }]
        },
        { 
          name: 'Revuelto de Picos 23g', 
          category: 'Panadería y Picos', 
          price: 13.13, 
          unit: 'Caja 125 bolsas', 
          description: 'Bolsitas individuales de picos variados para hostelería [5, 11].' 
        },
        { 
          name: 'Regañás y Bollioliva AOVE 160g', 
          category: 'Panadería y Picos', 
          price: 16.50, 
          unit: 'Caja 20 bolsas', 
          description: 'Panadería tradicional horneada con AOVE [12, 13].',
          variants: [{ name: 'Regañás', price: 16.50 }, { name: 'Bollioliva', price: 16.50 }]
        },
        { 
          name: 'Loncheados Ibéricos de Bellota 100g', 
          category: 'Ibéricos y Embutidos', 
          price: 4.35, 
          unit: 'Sobre 100g', 
          description: 'Selección de embutido ibérico de bellota en formato loncheado [3, 14].',
          variants: [{ name: 'Salchichón', price: 4.35 }, { name: 'Chorizo', price: 4.05 }, { name: 'Lomo', price: 8.03 }]
        },
        { 
          name: 'Jamón y Paleta (Pieza)', 
          category: 'Ibéricos y Embutidos', 
          price: 44.25, 
          unit: 'Kilo', 
          description: 'Piezas enteras de jamón y paleta [3, 14, 15].',
          variants: [{ name: 'Jamón Tartessos Etiqueta Roja', price: 44.25 }, { name: 'Jamón Selección', price: 38.25 }, { name: 'Paleta Cebo de Campo', price: 25.50 }]
        },
        { 
          name: 'Vaso Papel Ecoline Blanco 7 oz', 
          category: 'Envases y Vajilla', 
          price: 16.97, 
          unit: 'Caja 1000 uds', 
          description: 'Vaso ecológico de cartón blanco para bebidas (20 paquetes de 50) [16, 17].' 
        },
        { 
          name: 'Tapa Travel Blanca 7 oz', 
          category: 'Envases y Vajilla', 
          price: 21.04, 
          unit: 'Caja 1000 uds', 
          description: 'Tapas para vasos de cartón formato travel [16, 17].' 
        },
        { 
          name: 'Envase PP Oval con Tapa Bisagra', 
          category: 'Envases y Vajilla', 
          price: 58.16, 
          unit: 'Caja 600 uds', 
          description: 'Envase transparente ovalado para comida preparada [2, 17].',
          variants: [{ name: '500 cc', price: 58.16 }, { name: '750 cc', price: 59.97 }, { name: '1000 cc', price: 69.71 }]
        },
        { 
          name: 'Salsero PP Transparente 60ml', 
          category: 'Envases y Vajilla', 
          price: 42.75, 
          unit: 'Caja 2500 uds', 
          description: 'Envases pequeños para salsas [18, 19].' 
        },
        { 
          name: 'Vaso Sidra Eco TF 470 cc Reutilizable', 
          category: 'Envases y Vajilla', 
          price: 1.43, 
          unit: 'Paquete 25 uds', 
          description: 'Vaso ecológico formato sidra reutilizable [4, 20].' 
        },
        { 
          name: 'Cubiertos PS Transparente Lux 180mm', 
          category: 'Envases y Vajilla', 
          price: 46.59, 
          unit: 'Caja 2000 uds', 
          description: 'Cubiertos reutilizables transparentes de alta calidad [21, 22].',
          variants: [{ name: 'Tenedor', price: 46.59 }, { name: 'Cuchillo', price: 46.59 }, { name: 'Cuchara', price: 46.59 }]
        },
        { 
          name: 'Guantes de Nitrilo Eco-Negro S/P', 
          category: 'Limpieza y Consumibles', 
          price: 27.00, 
          unit: 'Caja 1000 uds', 
          description: 'Guantes negros sin polvo aptos para alimentación en 10 estuches de 100 [16, 17].',
          variants: [{ name: 'Talla S', price: 27.00 }, { name: 'Talla M', price: 27.00 }, { name: 'Talla L', price: 27.00 }, { name: 'Talla XL', price: 27.00 }]
        },
        { 
          name: 'Bolsas de Basura', 
          category: 'Limpieza y Consumibles', 
          price: 0.58, 
          unit: 'Rollo 25 uds', 
          description: 'Rollos de bolsas de basura resistentes [2, 17].',
          variants: [{ name: '52x58cm G-60', price: 0.58 }, { name: '85x105cm G-84', price: 0.91 }, { name: '85x105cm G-140', price: 1.22 }]
        },
        { 
          name: 'Bayeta Microfibra Terry 35x38cm', 
          category: 'Limpieza y Consumibles', 
          price: 1.58, 
          unit: 'Paquete 5 uds', 
          description: 'Bayeta de microfibra de alta absorción [23, 24].',
          variants: [{ name: 'Azul', price: 1.58 }, { name: 'Amarilla', price: 1.58 }, { name: 'Roja', price: 1.58 }, { name: 'Verde', price: 1.58 }, { name: 'Negra', price: 1.58 }]
        }
      ];

      for (const p of seedProducts) {
        if (!existingProds.includes(p.name)) {
          await addDoc(collection(db, 'products'), sanitizeForFirestore({ 
            ...p, 
            image: '', // User will upload later
            createdAt: serverTimestamp() 
          }));
        }
      }

      // Seed Settings
      const settingsSnap = await getDocs(collection(db, 'settings'));
      if (settingsSnap.empty) {
        const defaultSettings = {
          app_name: 'Suministros Hostelería',
          app_description: 'Tu proveedor de confianza para hostelería y alimentación.',
          banner_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&q=80&w=2070',
          hero_title: 'Suministros Profesionales',
          hero_subtitle: 'Calidad y servicio para tu negocio.',
          shipping_threshold: '30',
          shipping_cost: '2.95'
        };
        for (const [key, value] of Object.entries(defaultSettings)) {
          await setDoc(doc(db, 'settings', key), { value });
        }
      }
    };

    seedIfEmpty();
  }, [isAuthReady, isAdmin]);

  const getStatusInfo = (status: string, size = 14) => {
    switch (status) {
      case 'received': return { label: 'Pedido Recibido', color: 'bg-zinc-100 text-zinc-700', icon: <Clock size={size} /> };
      case 'preparing': return { label: 'En Preparación', color: 'bg-blue-100 text-blue-700', icon: <Package size={size} /> };
      case 'shipped': return { label: 'Enviado', color: 'bg-indigo-100 text-indigo-700', icon: <Truck size={size} /> };
      case 'out_for_delivery': return { label: 'A punto de recibirlo', color: 'bg-amber-100 text-amber-700', icon: <Truck size={size} /> };
      case 'delivered': return { label: 'Entregado', color: 'bg-emerald-100 text-emerald-700', icon: <CheckCircle2 size={size} /> };
      default: return { label: 'Pendiente', color: 'bg-zinc-100 text-zinc-700', icon: <Clock size={size} /> };
    }
  };

  useEffect(() => {
    if (isAdmin && orders.length > 0) {
      calculateStats();
    }
  }, [orders, isAdmin]);

  const calculateStats = () => {
    const totalSales = orders.reduce((sum, o) => sum + o.total, 0);
    const pendingOrders = orders.filter(o => o.status !== 'delivered').length;
    const pendingPayments = orders.filter(o => o.payment_status !== 'paid').reduce((sum, o) => sum + o.total, 0);
    
    const productMap: Record<string, number> = {};
    orders.forEach(order => {
      order.items.forEach(item => {
        productMap[item.name] = (productMap[item.name] || 0) + item.quantity;
      });
    });
    const productSales = Object.entries(productMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

    setStats({
      totalSales,
      pendingOrders,
      pendingPayments,
      productSales,
      totalOrders: orders.length
    });
  };

  const handleGoogleLogin = async (type: 'client' | 'admin') => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (type === 'admin' && result.user.email !== 'workspace@traineando.com') {
        await signOut(auth);
        addToast("Acceso denegado. Solo administradores autorizados.", "error");
        return;
      }
      
      if (type === 'client') {
        await setDoc(doc(db, 'users', result.user.uid), sanitizeForFirestore({
          clientName: result.user.displayName || 'Nueva Empresa',
          role: 'client',
          updatedAt: new Date().toISOString()
        }), { merge: true });
      }
      
      addToast("Sesión iniciada correctamente");
    } catch (e: any) {
      console.error("Google login error:", e);
      addToast("Error al iniciar sesión con Google", "error");
    }
  };

  const handleEmailLogin = async () => {
    if (!loginEmail || !loginPassword) {
      addToast("Por favor, rellena todos los campos", "error");
      return;
    }
    setIsLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
      addToast("Sesión iniciada correctamente");
    } catch (e: any) {
      console.error("Email login error:", e);
      addToast("Error al iniciar sesión. Comprueba tus credenciales.", "error");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEmailRegister = async () => {
    if (!loginEmail || !loginPassword || !loginCompanyName) {
      addToast("Por favor, rellena todos los campos", "error");
      return;
    }
    if (loginPassword.length < 6) {
      addToast("La contraseña debe tener al menos 6 caracteres", "error");
      return;
    }

    setIsRegistering(true);
    try {
      console.log("Iniciando registro para:", loginEmail);
      const result = await createUserWithEmailAndPassword(auth, loginEmail, loginPassword);
      if (result.user) {
        console.log("Usuario creado en Auth, guardando perfil en Firestore...");
        await setDoc(doc(db, 'users', result.user.uid), sanitizeForFirestore({
          clientName: loginCompanyName,
          clientEmail: loginEmail,
          role: 'client',
          updatedAt: new Date().toISOString()
        }), { merge: true });
        console.log("Perfil guardado correctamente");
      }
      addToast("Cuenta creada correctamente");
    } catch (e: any) {
      console.error("Registration error:", e);
      if (e.code === 'auth/email-already-in-use') {
        addToast("Este email ya está registrado", "error");
      } else if (e.code === 'auth/invalid-email') {
        addToast("Email no válido", "error");
      } else if (e.code === 'auth/weak-password') {
        addToast("La contraseña es muy débil", "error");
      } else {
        handleFirestoreError(e, OperationType.CREATE, 'users');
        addToast("Error al crear la cuenta: " + (e.message || "Error desconocido"), "error");
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const handleSaveProfile = async (updatedProfile: Partial<UserProfile>) => {
    if (!user) return;
    try {
      const newProfile = {
        ...profile,
        ...updatedProfile,
        uid: user.uid,
        updatedAt: new Date().toISOString()
      } as UserProfile;
      
      await setDoc(doc(db, 'users', user.uid), sanitizeForFirestore(newProfile), { merge: true });
      setProfile(newProfile);
      setCheckoutData(prev => ({
        ...prev,
        clientName: newProfile.clientName,
        clientEmail: newProfile.clientEmail || prev.clientEmail,
        clientPhone: newProfile.clientPhone || prev.clientPhone,
        deliveryAddress: newProfile.deliveryAddress || prev.deliveryAddress,
        billingAddress: newProfile.billingAddress || prev.billingAddress,
      }));
      addToast("Perfil actualizado correctamente");
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${user.uid}`);
      addToast("Error al actualizar el perfil", "error");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      addToast("Sesión cerrada");
      setView('catalog');
    } catch (e) {
      addToast("Error al cerrar sesión", "error");
    }
  };

  const addToast = (message: string, type: 'success' | 'error' = 'success') => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };

  const markNotificationAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const markAllNotificationsAsRead = async () => {
    try {
      const unread = notifications.filter(n => !n.read);
      await Promise.all(unread.map(n => updateDoc(doc(db, 'notifications', n.id), { read: true })));
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'notifications');
    }
  };

  const updateOrderStatus = async (orderId: string, status: string) => {
    try {
      const orderRef = doc(db, 'orders', orderId);
      const orderDoc = await getDoc(orderRef);
      if (!orderDoc.exists()) return;
      const orderData = orderDoc.data();

      await updateDoc(orderRef, { status });
      
      // Create notification
      const statusInfo = getStatusInfo(status);
      await addDoc(collection(db, 'notifications'), sanitizeForFirestore({
        userId: orderData.uid,
        orderId: orderId,
        title: `Estado de pedido: ${statusInfo.label}`,
        message: `Tu pedido #${orderId.slice(-6)} ha cambiado a: ${statusInfo.label}`,
        status: status,
        read: false,
        createdAt: new Date().toISOString()
      }));

      addToast("Estado del pedido actualizado");
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `orders/${orderId}`);
      addToast("Error al actualizar el pedido", "error");
    }
  };

  const updatePaymentStatus = async (orderId: string, payment_status: string) => {
    try {
      const orderRef = doc(db, 'orders', orderId);
      await updateDoc(orderRef, { payment_status });
      addToast("Estado de pago actualizado");
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `orders/${orderId}`);
      addToast("Error al actualizar el pago", "error");
    }
  };

  const saveProduct = async (product: Partial<Product>) => {
    try {
      if (product.id) {
        const { id, ...data } = product;
        await updateDoc(doc(db, 'products', id), sanitizeForFirestore(data));
      } else {
        await addDoc(collection(db, 'products'), sanitizeForFirestore({
          ...product,
          createdAt: serverTimestamp()
        }));
      }
      setIsProductModalOpen(false);
      setEditingProduct(null);
      addToast(product.id ? "Producto actualizado" : "Producto creado");
    } catch (e) {
      handleFirestoreError(e, product.id ? OperationType.UPDATE : OperationType.CREATE, 'products');
      addToast("Error al guardar el producto", "error");
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'products', id));
      addToast("Producto eliminado");
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `products/${id}`);
      addToast("Error al eliminar el producto", "error");
    }
  };

  const addCategory = async () => {
    if (!newCategoryName.trim()) return;
    try {
      await addDoc(collection(db, 'categories'), { name: newCategoryName });
      setNewCategoryName('');
      addToast("Categoría añadida");
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, 'categories');
      addToast("Error al añadir categoría", "error");
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'categories', id));
      addToast("Categoría eliminada");
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `categories/${id}`);
      addToast("Error al eliminar categoría", "error");
    }
  };

  const saveVariantType = async () => {
    if (!editingVariant?.name || !editingVariant?.options?.length) {
      addToast("Por favor, rellena el nombre y añade al menos una opción", "error");
      return;
    }
    try {
      if (editingVariant.id) {
        await setDoc(doc(db, 'variantTypes', editingVariant.id), sanitizeForFirestore(editingVariant));
      } else {
        await addDoc(collection(db, 'variantTypes'), sanitizeForFirestore(editingVariant));
      }
      setIsVariantModalOpen(false);
      setEditingVariant(null);
      addToast("Tipo de variante guardado");
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'variantTypes');
      addToast("Error al guardar variante", "error");
    }
  };

  const deleteVariantType = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'variantTypes', id));
      addToast("Variante eliminada");
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `variantTypes/${id}`);
      addToast("Error al eliminar variante", "error");
    }
  };

  const saveSettings = async () => {
    try {
      const promises = Object.entries(settings).map(([key, value]) => 
        setDoc(doc(db, 'settings', key), { value })
      );
      await Promise.all(promises);
      addToast("Apariencia actualizada correctamente");
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'settings');
      addToast("Error al guardar la configuración", "error");
    }
  };

  const openProductSheet = (product: Product) => {
    setSelectingProduct(product);
    const initialVars: Record<string, string> = {};
    if (product.variants && product.variants.length > 0) {
      // Group simple variants (those without options) into a single "Variante" group
      const simpleVariants = product.variants.filter(v => !v.options || v.options.length === 0);
      if (simpleVariants.length > 0) {
        initialVars['Variante'] = simpleVariants[0].name;
      }
      
      // Complex variants (those with options) get their own groups
      product.variants.forEach(v => {
        if (v.options && v.options.length > 0) {
          initialVars[v.name] = v.options[0];
        }
      });
    }
    setSelectedVariants(initialVars);
  };

  const addToCart = (product: Product, selectedVars?: Record<string, string>) => {
    if (product.variants && product.variants.length > 0 && !selectedVars) {
      setSelectingProduct(product);
      const initialVars: Record<string, string> = {};
      
      // Group simple variants (those without options) into a single "Variante" group
      const simpleVariants = product.variants.filter(v => !v.options || v.options.length === 0);
      if (simpleVariants.length > 0) {
        initialVars['Variante'] = simpleVariants[0].name;
      }
      
      // Complex variants (those with options) get their own groups
      product.variants.forEach(v => {
        if (v.options && v.options.length > 0) {
          initialVars[v.name] = v.options[0];
        }
      });
      
      setSelectedVariants(initialVars);
      return;
    }

    // Determine price based on selected variants or combinations
    let finalPrice = product.price;
    let combinationSku = '';
    if (selectedVars && product.combinations && product.combinations.length > 0) {
      const combination = product.combinations.find(c => 
        Object.entries(selectedVars).every(([k, v]) => c.selections[k] === v)
      );
      if (combination) {
        if (combination.enabled === false) {
          addToast("Esta combinación no está disponible", "error");
          return;
        }
        if (combination.stock !== undefined && combination.stock <= 0) {
          addToast("Esta combinación está agotada", "error");
          return;
        }
        finalPrice = combination.price;
        combinationSku = combination.sku || '';
      }
    } else if (selectedVars && product.variants) {
      // Simple variants (replace price)
      if (selectedVars['Variante']) {
        const variant = product.variants.find(v => v.name === selectedVars['Variante']);
        if (variant && variant.price !== undefined) {
          finalPrice = variant.price;
        }
      }
      
      // Complex variants (add extra price)
      product.variants.forEach(v => {
        if (v.options && v.options.length > 0 && selectedVars[v.name]) {
          const selectedOption = selectedVars[v.name];
          if (v.optionPrices && v.optionPrices[selectedOption] !== undefined) {
            finalPrice += v.optionPrices[selectedOption];
          }
        }
      });
    }

    setCart(prev => {
      const cartId = product.id + (selectedVars ? JSON.stringify(selectedVars) : '');
      const existing = prev.find(item => item.cartId === cartId);
      if (existing) {
        return prev.map(item => 
          item.cartId === cartId ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { 
        ...product, 
        price: finalPrice, 
        cartId, 
        quantity: 1, 
        selectedVariants: selectedVars || {},
        sku: combinationSku || product.id // Use combination SKU if available
      }];
    });
    setAddedProduct(product);
    setSelectingProduct(null);
    setSelectedVariants({});
  };

  const updateQuantity = (cartId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.cartId === cartId) {
        const newQty = Math.max(0, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const checkout = async () => {
    if (checkoutStep === 'cart') {
      setCheckoutStep('details');
      return;
    }
    if (checkoutStep === 'details') {
      if (!checkoutData.clientName || !checkoutData.clientEmail || !checkoutData.clientPhone || !checkoutData.deliveryAddress) {
        addToast("Por favor, rellena todos los campos obligatorios", "error");
        return;
      }
      
      // Save user profile automatically
      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid), sanitizeForFirestore({
            clientName: checkoutData.clientName,
            clientEmail: checkoutData.clientEmail,
            clientPhone: checkoutData.clientPhone,
            deliveryAddress: checkoutData.deliveryAddress,
            billingAddress: checkoutData.billingAddress,
            updatedAt: serverTimestamp()
          }), { merge: true });
        } catch (e) {
          console.error("Error saving user profile:", e);
        }
      }

      setCheckoutStep('payment');
      return;
    }
    
    if (checkoutData.paymentMethod === 'paypal') {
      // PayPal is handled by the PayPalButtons component
      return;
    }

    await finalizeOrder();
  };

  const handleSmartSuggestions = async () => {
    setIsSuggesting(true);
    const text = await getSmartSuggestions(products, orders);
    setSuggestions(text || "No hay sugerencias disponibles.");
    setIsSuggesting(false);
  };

  const toggleFavorite = async (productId: string) => {
    if (!user) return;
    try {
      const q = query(collection(db, 'favorites'), where('uid', '==', user.uid), where('productId', '==', productId));
      const snap = await getDocs(q);
      if (!snap.empty) {
        if (snap.docs && snap.docs.length > 0) {
        await deleteDoc(doc(db, 'favorites', snap.docs[0].id));
      }
      } else {
        await addDoc(collection(db, 'favorites'), sanitizeForFirestore({
          uid: user.uid,
          productId,
          createdAt: new Date().toISOString()
        }));
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'favorites');
    }
  };

  const categoryList = ['Todos', ...categories.map(c => c.name)];
  const filteredProducts = products.filter(p => 
    (activeCategory === 'Todos' || p.category === activeCategory) &&
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-zinc-900"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-zinc-900 flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white rounded-3xl p-8 w-full max-w-md shadow-2xl space-y-8"
        >
          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-zinc-900 rounded-2xl flex items-center justify-center text-white mx-auto mb-4">
              <Coffee size={32} />
            </div>
            <h1 className="text-2xl font-bold text-zinc-900">Bienvenido a Hostelería Pro</h1>
            <p className="text-zinc-500">Accede para gestionar tus suministros.</p>
          </div>

          {loginView === 'landing' && (
            <div className="space-y-4">
              <button 
                onClick={() => setLoginView('client-login')}
                className="w-full py-4 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 flex items-center justify-center gap-3"
              >
                <Store size={20} />
                Acceso Clientes
              </button>
              <button 
                onClick={() => setLoginView('admin-login')}
                className="w-full py-4 bg-white text-zinc-900 border border-zinc-200 rounded-xl font-bold hover:bg-zinc-50 transition-all flex items-center justify-center gap-3"
              >
                <SettingsIcon size={20} />
                Panel Administración
              </button>
            </div>
          )}

          {loginView === 'client-login' && (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Email</label>
                  <input 
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleEmailLogin()}
                    placeholder="tu@email.com"
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Contraseña</label>
                  <input 
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleEmailLogin()}
                    placeholder="••••••••"
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                  />
                </div>
                <button 
                  onClick={handleEmailLogin}
                  disabled={isLoggingIn}
                  className="w-full py-4 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoggingIn ? 'Iniciando sesión...' : 'Iniciar Sesión'}
                </button>
              </div>

              <div className="relative">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-100"></div></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-zinc-400">O continúa con</span></div>
              </div>

              <button 
                onClick={() => handleGoogleLogin('client')}
                className="w-full py-3 bg-white border border-zinc-200 rounded-xl font-bold hover:bg-zinc-50 transition-all flex items-center justify-center gap-3"
              >
                <img src="https://www.google.com/favicon.ico" className="w-4 h-4" alt="Google" />
                Google
              </button>

              <p className="text-center text-sm text-zinc-500">
                ¿No tienes cuenta? <button onClick={() => setLoginView('client-register')} className="text-zinc-900 font-bold hover:underline">Regístrate</button>
              </p>
              
              <button onClick={() => setLoginView('landing')} className="w-full text-xs text-zinc-400 font-bold uppercase tracking-widest hover:text-zinc-900 transition-colors">Volver</button>
            </div>
          )}

          {loginView === 'client-register' && (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre de la Empresa</label>
                  <input 
                    type="text"
                    value={loginCompanyName}
                    onChange={(e) => setLoginCompanyName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleEmailRegister()}
                    placeholder="Ej: Cafetería Central"
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Email</label>
                  <input 
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleEmailRegister()}
                    placeholder="tu@email.com"
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Contraseña</label>
                  <input 
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleEmailRegister()}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                  />
                </div>
                <button 
                  onClick={handleEmailRegister}
                  disabled={isRegistering}
                  className="w-full py-4 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isRegistering ? 'Creando cuenta...' : 'Crear Cuenta'}
                </button>
              </div>

              <p className="text-center text-sm text-zinc-500">
                ¿Ya tienes cuenta? <button onClick={() => setLoginView('client-login')} className="text-zinc-900 font-bold hover:underline">Inicia Sesión</button>
              </p>

              <button onClick={() => setLoginView('landing')} className="w-full text-xs text-zinc-400 font-bold uppercase tracking-widest hover:text-zinc-900 transition-colors">Volver</button>
            </div>
          )}

          {loginView === 'admin-login' && (
            <div className="space-y-6">
              <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl">
                <p className="text-xs text-amber-800 leading-relaxed">
                  Acceso restringido solo para administradores autorizados mediante cuenta de Google corporativa.
                </p>
              </div>
              <button 
                onClick={() => handleGoogleLogin('admin')}
                className="w-full py-4 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 flex items-center justify-center gap-3"
              >
                <img src="https://www.google.com/favicon.ico" className="w-4 h-4 brightness-0 invert" alt="Google" />
                Acceder con Google
              </button>
              <button onClick={() => setLoginView('landing')} className="w-full text-xs text-zinc-400 font-bold uppercase tracking-widest hover:text-zinc-900 transition-colors">Volver</button>
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col">
      {/* Toast Notifications */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3">
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md border ${
                toast.type === 'success' 
                  ? 'bg-emerald-900/90 text-white border-emerald-500/20' 
                  : 'bg-red-900/90 text-white border-red-500/20'
              }`}
            >
              {toast.type === 'success' ? <CheckCircle2 size={18} className="text-emerald-400" /> : <AlertCircle size={18} className="text-red-400" />}
              <span className="text-sm font-bold">{toast.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Product Modal */}
      <AnimatePresence>
        {isProductModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsProductModalOpen(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, y: 100 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 100 }}
              className="relative bg-white rounded-t-[32px] sm:rounded-[32px] w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col h-[92vh] sm:h-[85vh]"
            >
              <div className="p-6 border-b border-zinc-100 flex items-center justify-between bg-zinc-50 shrink-0">
                <div>
                  <h3 className="text-xl font-bold text-zinc-900">{editingProduct?.id ? 'Editar Producto' : 'Nuevo Producto'}</h3>
                  <p className="text-xs text-zinc-500">Completa la información del producto para el catálogo.</p>
                </div>
                <button 
                  onClick={() => setIsProductModalOpen(false)}
                  className="p-2 hover:bg-zinc-200 rounded-xl transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const product = {
                    ...editingProduct,
                    name: formData.get('name') as string,
                    price: parseFloat(formData.get('price') as string),
                    category: formData.get('category') as string,
                    unit: formData.get('unit') as string,
                    image: formData.get('image') as string,
                    description: formData.get('description') as string,
                  };
                  saveProduct(product);
                }}
                className="flex-1 flex flex-col min-h-0"
              >
                <div className="flex-1 overflow-y-scroll p-6 space-y-8 custom-scrollbar bg-white overscroll-contain touch-pan-y">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre del Producto</label>
                    <input 
                      name="name"
                      defaultValue={editingProduct?.name}
                      required
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Categoría</label>
                    <select 
                      name="category"
                      defaultValue={editingProduct?.category}
                      required
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Precio (€)</label>
                    <input 
                      name="price"
                      type="number"
                      step="0.01"
                      defaultValue={editingProduct?.price}
                      required
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Unidad de Venta</label>
                    <input 
                      name="unit"
                      placeholder="Ej: Caja 1000uds"
                      defaultValue={editingProduct?.unit}
                      required
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">URL de Imagen</label>
                  <div className="flex gap-4">
                    <input 
                      name="image"
                      defaultValue={editingProduct?.image}
                      className="flex-1 px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                    />
                    <div className="w-12 h-12 bg-zinc-100 rounded-xl flex items-center justify-center text-zinc-400 overflow-hidden border border-zinc-200">
                      {editingProduct?.image ? <img src={editingProduct.image} className="w-full h-full object-cover" /> : <ImageIcon size={20} />}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Descripción</label>
                  <textarea 
                    name="description"
                    rows={3}
                    defaultValue={editingProduct?.description}
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all resize-none"
                  />
                </div>

                {/* Variants Section */}
                <div className="space-y-4 pt-4 border-t border-zinc-100">
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 bg-zinc-900 text-white text-[10px] font-black rounded-md">PASO 1</span>
                        <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Variantes del Producto</h4>
                      </div>
                      <p className="text-[10px] text-zinc-500">Añade variantes como "Capacidad" o "Cantidad".</p>
                    </div>
                    <div className="flex gap-2">
                      <select 
                        id="variant-type-selector"
                        className="text-xs px-2 py-1 bg-zinc-900 text-white border border-zinc-900 rounded-lg outline-none cursor-pointer hover:bg-zinc-800 transition-all"
                        onChange={(e) => {
                          const vtId = e.target.value;
                          if (!vtId) return;
                          const vt = variantTypes.find(v => v.id === vtId);
                          if (vt && !editingProduct?.variants?.some(v => v.name === vt.name)) {
                            setEditingProduct(prev => {
                              if (!prev) return prev;
                              const newVariants = [...(prev.variants || []), { name: vt.name, options: vt.options }];
                              return { ...prev, variants: newVariants };
                            });
                          }
                          e.target.value = '';
                        }}
                      >
                        <option value="">+ Añadir Variante</option>
                        {variantTypes.map(vt => (
                          <option key={vt.id} value={vt.id} className="text-zinc-900 bg-white">{vt.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {editingProduct?.variants?.map((variant, vIndex) => {
                      const vt = variantTypes.find(v => v.name === variant.name);
                      const allOptions = vt ? vt.options : (variant.options || []);
                      
                      return (
                        <div key={vIndex} className="p-4 bg-zinc-50 rounded-2xl border border-zinc-200 space-y-4">
                          <div className="flex justify-between items-center">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 bg-zinc-900 text-white rounded-lg flex items-center justify-center text-[10px] font-bold">{vIndex + 1}</span>
                              <span className="font-bold text-sm text-zinc-900">{variant.name}</span>
                            </div>
                            <button 
                              type="button"
                              onClick={() => setEditingProduct(prev => {
                                if (!prev) return prev;
                                const newVariants = prev.variants?.filter((_, i) => i !== vIndex);
                                return { ...prev, variants: newVariants };
                              })}
                              className="text-zinc-400 hover:text-red-500 transition-colors p-1"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                          
                          <div className="space-y-3">
                            <div className="flex justify-between items-center">
                              <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Selecciona las opciones que usará este producto:</p>
                              <div className="flex items-center gap-3">
                                {(!variant.options || variant.options.length === 0) && (
                                  <span className="text-[9px] font-black text-red-500 animate-pulse">⚠️ SELECCIONA AL MENOS UNA</span>
                                )}
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(prev => {
                                      if (!prev || !prev.variants) return prev;
                                      const newVariants = [...prev.variants];
                                      newVariants[vIndex] = { ...newVariants[vIndex], options: [...allOptions] };
                                      return { ...prev, variants: newVariants };
                                    });
                                  }}
                                  className="text-[9px] font-bold text-blue-600 hover:underline"
                                >
                                  Seleccionar Todas
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {allOptions.map((opt, oIndex) => {
                                const isSelected = variant.options?.includes(opt);
                                
                                return (
                                  <button
                                    key={oIndex}
                                    type="button"
                                    onClick={() => {
                                      setEditingProduct(prev => {
                                        if (!prev || !prev.variants) return prev;
                                        const newVariants = [...prev.variants];
                                        const v = { ...newVariants[vIndex] };
                                        if (!isSelected) {
                                          v.options = [...(v.options || []), opt];
                                        } else {
                                          v.options = v.options?.filter(o => o !== opt);
                                        }
                                        newVariants[vIndex] = v;
                                        return { ...prev, variants: newVariants };
                                      });
                                    }}
                                    className={`flex items-center gap-2 p-2 rounded-xl border transition-all text-left ${
                                      isSelected 
                                        ? 'bg-zinc-900 border-zinc-900 text-white shadow-md' 
                                        : 'bg-white border-zinc-200 text-zinc-600 hover:border-zinc-400'
                                    }`}
                                  >
                                    <div className={`w-3 h-3 rounded-full border ${isSelected ? 'bg-white border-white' : 'border-zinc-300'}`} />
                                    <span className="text-[10px] font-bold truncate">{opt}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {(!editingProduct?.variants || editingProduct.variants.length === 0) && (
                      <div className="text-center py-8 border-2 border-dashed border-zinc-200 rounded-[32px] bg-zinc-50/50">
                        <div className="w-12 h-12 bg-zinc-100 rounded-2xl flex items-center justify-center text-zinc-400 mx-auto mb-3">
                          <Plus size={24} />
                        </div>
                        <p className="text-xs font-bold text-zinc-900">No hay variantes</p>
                        <p className="text-[10px] text-zinc-500 mt-1">Añade variantes arriba para empezar a relacionarlas.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Combinations Section */}
                <div className="space-y-4 pt-6 border-t border-zinc-100">
                  <div className="bg-blue-600 text-white p-6 rounded-[32px] space-y-4 shadow-xl shadow-blue-600/20 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-10">
                      <RefreshCw size={120} className="animate-spin-slow" />
                    </div>
                    
                    <div className="flex items-center gap-3 relative z-10">
                      <div className="p-2 bg-white/20 rounded-xl">
                        <RefreshCw size={18} className="text-white animate-spin-slow" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 bg-white text-blue-600 text-[10px] font-black rounded-md">PASO 2</span>
                          <h4 className="text-sm font-bold uppercase tracking-wider">Mezclador de Variantes</h4>
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-blue-100 leading-tight relative z-10">
                      Pulsa el botón de abajo para generar la tabla de precios combinando tus variantes.
                    </p>
                        {editingProduct?.variants && editingProduct.variants.length > 0 && (
                          <div className="mt-2 p-2 bg-white/10 rounded-xl border border-white/20">
                            <p className="text-[10px] font-bold text-white uppercase tracking-wider">Resumen de mezcla:</p>
                            <div className="flex flex-wrap gap-2 mt-1">
                              {editingProduct.variants.map((v, i) => (
                                <span key={i} className="text-[9px] bg-white/20 px-2 py-0.5 rounded-md">
                                  {v.name}: {v.options?.length || 0} opciones
                                </span>
                              ))}
                            </div>
                            {(() => {
                              const counts = editingProduct.variants.map(v => v.options?.length || 0);
                              const totalCombos = counts.length > 0 ? counts.reduce((a, b) => a * b, 1) : 0;
                              if (totalCombos > 0) {
                                return (
                                  <p className="text-[10px] font-black text-white mt-2 flex items-center gap-1">
                                    <CheckCircle2 size={10} />
                                    Se generarán {totalCombos} combinaciones de precios.
                                  </p>
                                );
                              }
                              return (
                                <p className="text-[10px] font-black text-red-200 mt-2 flex items-center gap-1">
                                  <AlertCircle size={10} />
                                  Selecciona opciones arriba para poder mezclar.
                                </p>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    
                    <motion.button 
                      type="button"
                      animate={{ scale: [1, 1.02, 1] }}
                      transition={{ repeat: Infinity, duration: 2 }}
                      onClick={() => {
                        const variantsWithOpts = editingProduct?.variants?.filter(v => v.options && v.options.length > 0) || [];
                        if (variantsWithOpts.length < 1) {
                          addToast("¡Atención! Primero añade variantes y selecciona sus opciones arriba.", "error");
                          return;
                        }

                        const cartesian = (...args: any[][]) => args.reduce((a, b) => a.flatMap(d => b.map(e => [d, e].flat())));
                        const optionArrays = variantsWithOpts.map(v => v.options || []);
                        
                        let combos = [];
                        if (optionArrays.length === 1) {
                          combos = optionArrays[0].map(opt => [opt]);
                        } else {
                          combos = cartesian(...optionArrays);
                        }

                        const newCombinations = combos.map((combo: any) => {
                          const comboArr = Array.isArray(combo) ? combo : [combo];
                          const selections: Record<string, string> = {};
                          variantsWithOpts.forEach((v, i) => {
                            selections[v.name] = comboArr[i];
                          });
                          
                          const existing = editingProduct?.combinations?.find(c => 
                            Object.entries(selections).every(([k, v]) => c.selections[k] === v)
                          );

                          return {
                            id: existing?.id || Math.random().toString(36).substr(2, 9),
                            selections,
                            price: existing ? existing.price : editingProduct?.price || 0,
                            originalPrice: existing?.originalPrice || editingProduct?.price || 0,
                            sku: existing?.sku || `${editingProduct?.name.substring(0,3).toUpperCase()}-${Object.values(selections).join('-').substring(0,10)}`,
                            ean: existing?.ean || '',
                            stock: existing?.stock || 0,
                            enabled: existing?.enabled !== undefined ? existing.enabled : true
                          };
                        });

                        setEditingProduct(prev => prev ? { ...prev, combinations: newCombinations } : prev);
                        addToast(`¡Mezcla completada! Se han generado ${newCombinations.length} combinaciones.`, "success");
                      }}
                      className="w-full py-5 bg-white text-blue-600 rounded-2xl text-base font-black hover:bg-blue-50 transition-all shadow-2xl flex items-center justify-center gap-3 uppercase tracking-widest relative z-10 border-4 border-blue-400/30"
                    >
                      <RefreshCw size={20} />
                      {(() => {
                        const counts = editingProduct?.variants?.map(v => v.options?.length || 0) || [];
                        const totalCombos = counts.length > 0 ? counts.reduce((a, b) => a * b, 1) : 0;
                        return totalCombos > 0 
                          ? `MEZCLAR Y GENERAR ${totalCombos} PRECIOS`
                          : "MEZCLAR VARIANTES Y GENERAR PRECIOS";
                      })()}
                    </motion.button>

                  <div className="overflow-x-auto custom-scrollbar border border-zinc-200 rounded-2xl">
                    {editingProduct?.combinations && editingProduct.combinations.length > 0 ? (
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-zinc-50 border-b border-zinc-200">
                            {Object.keys(editingProduct.combinations[0].selections).map(key => (
                              <th key={key} className="py-3 px-4 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{key}</th>
                            ))}
                            <th className="py-3 px-4 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">SKU / EAN</th>
                            <th className="py-3 px-4 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Precio (€)</th>
                            <th className="py-3 px-4 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Stock</th>
                            <th className="py-3 px-4 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {editingProduct.combinations.map((combo, cIndex) => (
                            <tr key={combo.id} className={`border-b border-zinc-100 hover:bg-zinc-50/50 transition-colors ${!combo.enabled ? 'bg-zinc-50/50 opacity-60' : ''}`}>
                              {Object.values(combo.selections).map((val, vIdx) => (
                                <td key={vIdx} className="py-4 px-4 text-xs font-bold text-zinc-900">{val}</td>
                              ))}
                              <td className="py-4 px-4 space-y-2 min-w-[150px]">
                                <input 
                                  type="text"
                                  placeholder="SKU"
                                  value={combo.sku || ''}
                                  onChange={(e) => {
                                    setEditingProduct(prev => {
                                      if (!prev || !prev.combinations) return prev;
                                      const newCombos = [...prev.combinations];
                                      newCombos[cIndex] = { ...newCombos[cIndex], sku: e.target.value };
                                      return { ...prev, combinations: newCombos };
                                    });
                                  }}
                                  className="w-full px-2 py-1.5 text-[10px] bg-white border border-zinc-200 rounded-lg outline-none focus:border-zinc-900 transition-all"
                                />
                                <input 
                                  type="text"
                                  placeholder="EAN"
                                  value={combo.ean || ''}
                                  onChange={(e) => {
                                    setEditingProduct(prev => {
                                      if (!prev || !prev.combinations) return prev;
                                      const newCombos = [...prev.combinations];
                                      newCombos[cIndex] = { ...newCombos[cIndex], ean: e.target.value };
                                      return { ...prev, combinations: newCombos };
                                    });
                                  }}
                                  className="w-full px-2 py-1.5 text-[10px] bg-white border border-zinc-200 rounded-lg outline-none focus:border-zinc-900 transition-all"
                                />
                              </td>
                              <td className="py-4 px-4 space-y-2 min-w-[140px]">
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] text-zinc-400 w-10">Original:</span>
                                  <input 
                                    type="number"
                                    step="0.01"
                                    value={combo.originalPrice || 0}
                                    onChange={(e) => {
                                      setEditingProduct(prev => {
                                        if (!prev || !prev.combinations) return prev;
                                        const newCombos = [...prev.combinations];
                                        newCombos[cIndex] = { ...newCombos[cIndex], originalPrice: parseFloat(e.target.value) || 0 };
                                        return { ...prev, combinations: newCombos };
                                      });
                                    }}
                                    className="w-full px-2 py-1 text-[10px] bg-white border border-zinc-200 rounded-lg outline-none"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] text-zinc-900 font-bold w-10">Final:</span>
                                  <input 
                                    type="number"
                                    step="0.01"
                                    value={combo.price}
                                    onChange={(e) => {
                                      setEditingProduct(prev => {
                                        if (!prev || !prev.combinations) return prev;
                                        const newCombos = [...prev.combinations];
                                        newCombos[cIndex] = { ...newCombos[cIndex], price: parseFloat(e.target.value) || 0 };
                                        return { ...prev, combinations: newCombos };
                                      });
                                    }}
                                    className="w-full px-2 py-1 text-[10px] bg-white border border-zinc-200 rounded-lg outline-none font-bold"
                                  />
                                </div>
                              </td>
                              <td className="py-4 px-4">
                                <input 
                                  type="number"
                                  value={combo.stock || 0}
                                  onChange={(e) => {
                                    setEditingProduct(prev => {
                                      if (!prev || !prev.combinations) return prev;
                                      const newCombos = [...prev.combinations];
                                      newCombos[cIndex] = { ...newCombos[cIndex], stock: parseInt(e.target.value) || 0 };
                                      return { ...prev, combinations: newCombos };
                                    });
                                  }}
                                  className="w-20 px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg outline-none focus:border-zinc-900"
                                />
                              </td>
                              <td className="py-4 px-4">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(prev => {
                                      if (!prev || !prev.combinations) return prev;
                                      const newCombos = [...prev.combinations];
                                      newCombos[cIndex] = { ...newCombos[cIndex], enabled: !newCombos[cIndex].enabled };
                                      return { ...prev, combinations: newCombos };
                                    });
                                  }}
                                  className={`w-10 h-5 rounded-full transition-all relative ${combo.enabled ? 'bg-zinc-900' : 'bg-zinc-200'}`}
                                >
                                  <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${combo.enabled ? 'left-6' : 'left-1'}`} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="bg-zinc-50 border border-dashed border-zinc-200 rounded-[32px] p-12 text-center">
                        <div className="w-16 h-16 bg-white rounded-3xl flex items-center justify-center text-zinc-300 mx-auto mb-4 shadow-sm">
                          <Table size={32} />
                        </div>
                        <p className="text-sm font-bold text-zinc-900">Tabla de Combinaciones Vacía</p>
                        <p className="text-xs text-zinc-500 mt-2 max-w-xs mx-auto">
                          Añade variantes arriba y pulsa el botón azul de "Mezclador" para generar automáticamente todas las combinaciones posibles.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

                <div className="p-4 border-t border-zinc-100 bg-zinc-50 flex flex-col sm:flex-row gap-3 shrink-0">
                  <button 
                    type="button"
                    onClick={() => setIsProductModalOpen(false)}
                    className="flex-1 py-3 bg-zinc-100 text-zinc-600 rounded-xl font-bold hover:bg-zinc-200 transition-all text-sm"
                  >
                    Cancelar
                  </button>
                  {editingProduct?.variants && editingProduct.variants.length > 0 && (
                    <button 
                      type="button"
                      onClick={() => {
                        const variantsWithOpts = editingProduct?.variants?.filter(v => v.options && v.options.length > 0) || [];
                        if (variantsWithOpts.length < 1) {
                          addToast("¡Atención! Primero añade variantes y selecciona sus opciones arriba.", "error");
                          return;
                        }

                        const cartesian = (...args: any[][]) => args.reduce((a, b) => a.flatMap(d => b.map(e => [d, e].flat())));
                        const optionArrays = variantsWithOpts.map(v => v.options || []);
                        
                        let combos = [];
                        if (optionArrays.length === 1) {
                          combos = optionArrays[0].map(opt => [opt]);
                        } else {
                          combos = cartesian(...optionArrays);
                        }

                        const newCombinations = combos.map((combo: any) => {
                          const comboArr = Array.isArray(combo) ? combo : [combo];
                          const selections: Record<string, string> = {};
                          variantsWithOpts.forEach((v, i) => {
                            selections[v.name] = comboArr[i];
                          });
                          
                          const existing = editingProduct?.combinations?.find(c => 
                            Object.entries(selections).every(([k, v]) => c.selections[k] === v)
                          );

                          return {
                            id: existing?.id || Math.random().toString(36).substr(2, 9),
                            selections,
                            price: existing ? existing.price : editingProduct?.price || 0,
                            originalPrice: existing?.originalPrice || editingProduct?.price || 0,
                            sku: existing?.sku || `${editingProduct?.name.substring(0,3).toUpperCase()}-${Object.values(selections).join('-').substring(0,10)}`,
                            ean: existing?.ean || '',
                            stock: existing?.stock || 0,
                            enabled: existing?.enabled !== undefined ? existing.enabled : true
                          };
                        });

                        setEditingProduct(prev => prev ? { ...prev, combinations: newCombinations } : prev);
                        addToast(`¡Mezcla completada! Se han generado ${newCombinations.length} combinaciones.`, "success");
                      }}
                      className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 text-sm flex items-center justify-center gap-2"
                    >
                      <RefreshCw size={16} />
                      Mezclar
                    </button>
                  )}
                  <button 
                    type="submit"
                    className="flex-1 py-3 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-lg shadow-zinc-900/20 text-sm"
                  >
                    Guardar Producto
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Navigation */}
      {!isAdmin && user && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md border-t border-zinc-200 px-6 py-3 z-50 flex items-center justify-between">
          <button 
            onClick={() => setView('catalog')}
            className={`flex flex-col items-center gap-1 ${view === 'catalog' ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            <Coffee size={20} className={view === 'catalog' ? 'fill-zinc-900' : ''} />
            <span className="text-[10px] font-bold uppercase tracking-tighter">Catálogo</span>
          </button>
          <button 
            onClick={() => setView('favorites')}
            className={`flex flex-col items-center gap-1 ${view === 'favorites' ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            <Heart size={20} className={view === 'favorites' ? 'fill-zinc-900' : ''} />
            <span className="text-[10px] font-bold uppercase tracking-tighter">Favoritos</span>
          </button>
          <button 
            onClick={() => setView('notifications')}
            className={`flex flex-col items-center gap-1 relative ${view === 'notifications' ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            <Bell size={20} className={view === 'notifications' ? 'fill-zinc-900' : ''} />
            <span className="text-[10px] font-bold uppercase tracking-tighter">Avisos</span>
            {notifications.filter(n => !n.read).length > 0 && (
              <span className="absolute -top-1 right-1 w-2 h-2 bg-red-500 rounded-full border border-white"></span>
            )}
          </button>
          <button 
            onClick={() => setView('history')}
            className={`flex flex-col items-center gap-1 ${view === 'history' ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            <History size={20} />
            <span className="text-[10px] font-bold uppercase tracking-tighter">Pedidos</span>
          </button>
          <button 
            onClick={() => setView('profile')}
            className={`flex flex-col items-center gap-1 ${view === 'profile' ? 'text-zinc-900' : 'text-zinc-400'}`}
          >
            <User size={20} className={view === 'profile' ? 'fill-zinc-900' : ''} />
            <span className="text-[10px] font-bold uppercase tracking-tighter">Perfil</span>
          </button>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-red-500 text-white text-center py-2 text-sm font-medium sticky top-0 z-[100] animate-in slide-in-from-top">
          Sin conexión a Internet. Algunas funciones pueden no estar disponibles.
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-zinc-900 rounded-xl flex items-center justify-center text-white">
              <Coffee size={24} />
            </div>
            <h1 className="text-xl font-bold tracking-tight">{settings.app_name}</h1>
          </div>

          <nav className="hidden md:flex items-center gap-8">
            <button 
              onClick={() => setView('catalog')}
              className={`text-sm font-medium transition-colors ${view === 'catalog' ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'}`}
            >
              Catálogo
            </button>
            {!isAdmin && (
              <button 
                onClick={() => setView('favorites')}
                className={`text-sm font-medium transition-colors ${view === 'favorites' ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'} flex items-center gap-1.5`}
              >
                <Heart size={16} className={view === 'favorites' ? 'fill-zinc-900' : ''} />
                Favoritos
              </button>
            )}
            <button 
              onClick={() => setView('history')}
              className={`text-sm font-medium transition-colors ${view === 'history' ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'}`}
            >
              {isAdmin ? 'Todos los Pedidos' : 'Mis Pedidos'}
            </button>
            {!isAdmin && (
              <button 
                onClick={() => setView('profile')}
                className={`text-sm font-medium transition-colors ${view === 'profile' ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'}`}
              >
                Mi Perfil
              </button>
            )}
            {isAdmin && (
              <button 
                onClick={() => {
                  setView('admin');
                  setAdminSubView('products');
                }}
                className={`text-sm font-medium transition-colors ${view === 'admin' ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'}`}
              >
                Administración
              </button>
            )}
            {deferredPrompt && (
              <button 
                onClick={handleInstallClick}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/20 animate-pulse"
              >
                <Download size={14} />
                Instalar App
              </button>
            )}
          </nav>

          <div className="flex items-center gap-4">
            <div 
              onClick={() => !isAdmin && setView('profile')}
              className={`hidden sm:flex flex-col items-end mr-2 ${!isAdmin ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
            >
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                {isAdmin ? 'Administrador' : 'Empresa'}
              </span>
              <span className="text-sm font-medium text-zinc-900">
                {isAdmin ? user.displayName : (profile?.clientName || checkoutData.clientName)}
              </span>
            </div>
            <button 
              onClick={() => setView('notifications')}
              className={`relative p-2 rounded-xl transition-all ${view === 'notifications' ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900'}`}
              title="Notificaciones"
            >
              <Bell size={20} />
              {notifications.filter(n => !n.read).length > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
              )}
            </button>
            <button 
              onClick={() => setIsCartOpen(true)}
              className="relative p-2 text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              <ShoppingBag size={22} />
              {cart.length > 0 && (
                <span className="absolute top-0 right-0 w-5 h-5 bg-zinc-900 text-white text-[10px] font-bold flex items-center justify-center rounded-full border-2 border-white">
                  {cart.reduce((s, i) => s + i.quantity, 0)}
                </span>
              )}
            </button>
            <button 
              onClick={handleLogout}
              className="p-2 text-zinc-400 hover:text-zinc-900 transition-colors"
              title="Cerrar Sesión"
            >
              <X size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-8">
        {isAdmin && view === 'admin' && (
          <div className="mb-8 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-zinc-200 shadow-sm">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'products', label: 'Productos', icon: Box },
              { id: 'orders', label: 'Pedidos', icon: ClipboardList },
              { id: 'payments', label: 'Pagos', icon: CreditCard },
              { id: 'variants', label: 'Variantes', icon: Palette },
              { id: 'redesign', label: 'Rediseña', icon: SettingsIcon },
            ].map(tab => (
              <button 
                key={tab.id}
                onClick={() => setAdminSubView(tab.id as any)}
                className={`flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all ${
                  adminSubView === tab.id 
                    ? 'bg-zinc-900 text-white shadow-lg shadow-zinc-900/20' 
                    : 'text-zinc-500 hover:bg-zinc-50'
                }`}
              >
                <tab.icon size={18} />
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {view === 'notifications' && (
          <div className="max-w-3xl mx-auto space-y-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-zinc-900 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-zinc-900/20">
                  <Bell size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-zinc-900">Notificaciones</h2>
                  <p className="text-zinc-500 text-sm">Mantente al día con tus pedidos</p>
                </div>
              </div>
              {notifications.some(n => !n.read) && (
                <button 
                  onClick={markAllNotificationsAsRead}
                  className="text-xs font-bold text-zinc-400 uppercase tracking-widest hover:text-zinc-900 transition-colors"
                >
                  Marcar todas como leídas
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-3xl p-12 text-center space-y-4">
                <div className="w-16 h-16 bg-zinc-50 rounded-full flex items-center justify-center mx-auto text-zinc-300">
                  <Bell size={32} />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-lg">Sin notificaciones</h3>
                  <p className="text-zinc-500">Te avisaremos cuando haya novedades sobre tus pedidos.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {notifications.map(notification => (
                  <div 
                    key={notification.id} 
                    className={`bg-white border rounded-3xl p-6 transition-all ${
                      notification.read ? 'border-zinc-100 opacity-75' : 'border-zinc-900 shadow-xl shadow-zinc-900/5'
                    }`}
                  >
                    <div className="flex gap-4">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        getStatusInfo(notification.status).color
                      } bg-opacity-10`}>
                        {getStatusInfo(notification.status).icon}
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex justify-between items-start">
                          <h4 className="font-bold text-zinc-900">{notification.title}</h4>
                          <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                            {new Date(notification.createdAt).toLocaleDateString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-sm text-zinc-600 leading-relaxed">{notification.message}</p>
                        {!notification.read && (
                          <button 
                            onClick={() => markNotificationAsRead(notification.id)}
                            className="text-xs font-bold text-zinc-900 hover:underline pt-2"
                          >
                            Marcar como leída
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'catalog' && (
          <div className="space-y-8">
            {deferredPrompt && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="md:hidden bg-zinc-900 text-white p-4 rounded-2xl flex items-center justify-between shadow-lg"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center">
                    <Download size={20} />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Instalar Aplicación</p>
                    <p className="text-[10px] text-zinc-400">Acceso rápido y mejor experiencia</p>
                  </div>
                </div>
                <button 
                  onClick={handleInstallClick}
                  className="px-4 py-2 bg-white text-zinc-900 text-xs font-black uppercase rounded-xl hover:bg-zinc-100 transition-colors"
                >
                  Instalar
                </button>
              </motion.div>
            )}
            {/* Hero Section */}
            <div className="relative h-[300px] rounded-[32px] overflow-hidden shadow-2xl">
              <img 
                src={settings.banner_url || null}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-zinc-900/80 via-zinc-900/40 to-transparent flex flex-col justify-center px-12">
                <motion.div 
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="space-y-4"
                >
                  <span className="px-3 py-1 bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest rounded-full">Profesional</span>
                  <h2 className="text-4xl md:text-5xl font-black text-white leading-none tracking-tighter max-w-md">
                    {settings.hero_title}
                  </h2>
                  <p className="text-zinc-200 text-lg font-medium max-w-sm leading-tight">
                    {settings.hero_subtitle}
                  </p>
                </motion.div>
              </div>
            </div>

            {/* Search and Filter */}
            <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
              <div className="relative w-full md:w-96">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                <input 
                  type="text" 
                  placeholder="Buscar productos..."
                  className="w-full pl-10 pr-4 py-2 bg-white border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-900/10 transition-all"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2 w-full md:w-auto no-scrollbar">
                {categoryList.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                      activeCategory === cat 
                        ? 'bg-zinc-900 text-white' 
                        : 'bg-white text-zinc-600 border border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Smart Suggestions Banner */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-zinc-900 rounded-2xl p-6 text-white overflow-hidden relative"
            >
              <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-zinc-400 text-sm font-medium uppercase tracking-wider">
                    <Sparkles size={16} className="text-amber-400" />
                    Asistente Inteligente
                  </div>
                  <h2 className="text-2xl font-semibold">¿Necesitas ayuda con tu pedido?</h2>
                  <p className="text-zinc-400 max-w-lg">Analizamos tu historial para sugerirte los suministros que podrías necesitar hoy.</p>
                </div>
                <button 
                  onClick={handleSmartSuggestions}
                  disabled={isSuggesting}
                  className="px-6 py-3 bg-white text-zinc-900 rounded-xl font-bold hover:bg-zinc-100 transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  {isSuggesting ? 'Analizando...' : 'Obtener Sugerencias'}
                </button>
              </div>
              
              {/* Background Decoration */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -mr-20 -mt-20 blur-3xl" />
              <div className="absolute bottom-0 left-0 w-48 h-48 bg-white/5 rounded-full -ml-10 -mb-10 blur-2xl" />
            </motion.div>

            <AnimatePresence>
              {suggestions && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-amber-50 border border-amber-200 rounded-2xl p-6"
                >
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="font-bold text-amber-900 flex items-center gap-2">
                      <Sparkles size={18} />
                      Sugerencias de Hostelería Pro AI
                    </h3>
                    <button onClick={() => setSuggestions(null)} className="text-amber-900/50 hover:text-amber-900">
                      <X size={18} />
                    </button>
                  </div>
                  <div className="prose prose-amber prose-sm max-w-none">
                    <ReactMarkdown>{suggestions}</ReactMarkdown>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Product Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredProducts.map(product => (
                <motion.div 
                  layout
                  key={product.id}
                  className="group bg-white border border-zinc-200 rounded-2xl overflow-hidden hover:shadow-xl hover:shadow-zinc-200/50 transition-all duration-300"
                >
                  <div 
                    className="aspect-square overflow-hidden bg-zinc-100 relative cursor-pointer"
                    onClick={() => openProductSheet(product)}
                  >
                    {product.image ? (
                      <img 
                        src={product.image} 
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-100 flex items-center justify-center text-zinc-400">
                        <ImageIcon size={48} />
                      </div>
                    )}
                    <div className="absolute top-3 left-3">
                      <span className="px-2 py-1 bg-white/90 backdrop-blur-sm rounded-lg text-[10px] font-bold uppercase tracking-wider text-zinc-600 border border-zinc-200">
                        {product.category}
                      </span>
                    </div>
                    {!isAdmin && (
                      <div className="absolute top-3 right-3">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(product.id);
                          }}
                          className={`p-2 rounded-xl backdrop-blur-md transition-all ${
                            favorites.includes(product.id) 
                              ? 'bg-red-500 text-white shadow-lg shadow-red-500/20' 
                              : 'bg-white/90 text-zinc-400 hover:text-red-500'
                          }`}
                        >
                          <Heart size={18} className={favorites.includes(product.id) ? 'fill-current' : ''} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="p-5 space-y-4">
                    <div>
                      <h3 className="font-semibold text-zinc-900 leading-tight">{product.name}</h3>
                      <p className="text-xs text-zinc-500 mt-1">{product.unit}</p>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-lg font-bold text-zinc-900">
                        {product.price.toFixed(2)}€
                      </div>
                      <button 
                        onClick={() => addToCart(product)}
                        className="p-2 bg-zinc-900 text-white rounded-xl hover:bg-zinc-800 transition-colors shadow-lg shadow-zinc-900/10"
                      >
                        <Plus size={20} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {view === 'profile' && (
          profile ? (
            <div className="max-w-4xl mx-auto space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl font-bold text-zinc-900">Perfil del Negocio</h2>
                <p className="text-zinc-500">Gestiona la información de tu cafetería y datos de entrega.</p>
              </div>
              <button 
                onClick={() => setView('catalog')}
                className="px-4 py-2 text-sm font-bold text-zinc-600 hover:text-zinc-900 transition-colors flex items-center gap-2"
              >
                <ChevronRight size={16} className="rotate-180" />
                Volver al Catálogo
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm space-y-8">
                  <div className="flex items-center gap-4 pb-6 border-b border-zinc-100">
                    <div className="w-16 h-16 bg-zinc-900 rounded-2xl flex items-center justify-center text-white">
                      <Building2 size={32} />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-zinc-900">{profile.clientName}</h3>
                      <p className="text-sm text-zinc-500">ID de Cliente: {profile.uid ? profile.uid.slice(0, 8) : '...'}...</p>
                    </div>
                  </div>

                  <form 
                    onSubmit={(e) => {
                      e.preventDefault();
                      const formData = new FormData(e.currentTarget);
                      handleSaveProfile({
                        clientName: formData.get('clientName') as string,
                        clientEmail: formData.get('clientEmail') as string,
                        clientPhone: formData.get('clientPhone') as string,
                        deliveryAddress: formData.get('deliveryAddress') as string,
                        billingAddress: formData.get('billingAddress') as string,
                      });
                    }}
                    className="space-y-6"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre del Negocio</label>
                        <div className="relative">
                          <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                          <input 
                            name="clientName"
                            defaultValue={profile.clientName}
                            required
                            className="w-full pl-12 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Email de Contacto</label>
                        <div className="relative">
                          <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                          <input 
                            name="clientEmail"
                            type="email"
                            defaultValue={profile.clientEmail}
                            className="w-full pl-12 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Teléfono</label>
                        <div className="relative">
                          <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                          <input 
                            name="clientPhone"
                            defaultValue={profile.clientPhone}
                            className="w-full pl-12 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Dirección de Entrega Principal</label>
                      <div className="relative">
                        <MapPin className="absolute left-4 top-3 text-zinc-400" size={18} />
                        <textarea 
                          name="deliveryAddress"
                          defaultValue={profile.deliveryAddress}
                          rows={3}
                          className="w-full pl-12 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all resize-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Datos de Facturación (Opcional)</label>
                      <div className="relative">
                        <ClipboardList className="absolute left-4 top-3 text-zinc-400" size={18} />
                        <textarea 
                          name="billingAddress"
                          defaultValue={profile.billingAddress}
                          rows={2}
                          placeholder="CIF, Razón Social, Dirección Fiscal..."
                          className="w-full pl-12 pr-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900/10 outline-none transition-all resize-none"
                        />
                      </div>
                    </div>

                    <div className="pt-4">
                      <button 
                        type="submit"
                        className="w-full py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 flex items-center justify-center gap-2"
                      >
                        <Save size={20} />
                        Guardar Cambios
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm space-y-6">
                  <div className="flex items-center gap-3 text-zinc-900">
                    <Download size={20} />
                    <h4 className="font-bold">Instalar Aplicación</h4>
                  </div>
                  <p className="text-sm text-zinc-500 leading-relaxed">
                    Instala nuestra aplicación para recibir notificaciones y acceder más rápido a tus pedidos.
                  </p>
                  <div className="space-y-4 pt-2">
                    {deferredPrompt ? (
                      <button 
                        onClick={handleInstallClick}
                        className="w-full py-3 bg-emerald-500 text-white rounded-xl font-bold hover:bg-emerald-600 transition-all flex items-center justify-center gap-2"
                      >
                        <Download size={18} />
                        Instalar Ahora
                      </button>
                    ) : (
                      <div className="space-y-4">
                        <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                          <p className="text-xs font-bold text-zinc-900 mb-2 flex items-center gap-2">
                            <img src="https://www.google.com/favicon.ico" className="w-3 h-3" alt="Chrome" />
                            En Android / Chrome
                          </p>
                          <p className="text-[10px] text-zinc-500">Pulsa en los tres puntos (⋮) y selecciona "Instalar aplicación".</p>
                        </div>
                        <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                          <p className="text-xs font-bold text-zinc-900 mb-2 flex items-center gap-2">
                            <img src="https://www.apple.com/favicon.ico" className="w-3 h-3" alt="Safari" />
                            En iPhone / Safari
                          </p>
                          <p className="text-[10px] text-zinc-500">Pulsa el botón "Compartir" (↑) y selecciona "Añadir a la pantalla de inicio".</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-zinc-900 text-white p-8 rounded-3xl space-y-6 relative overflow-hidden">
                  <div className="relative z-10 space-y-4">
                    <div className="flex items-center gap-2 text-emerald-400">
                      <CreditCard size={20} />
                      <span className="text-xs font-bold uppercase tracking-widest">Métodos de Pago</span>
                    </div>
                    <h4 className="text-xl font-bold">Pagos Guardados</h4>
                    <p className="text-zinc-400 text-sm leading-relaxed">
                      Tus métodos de pago preferidos se guardan para agilizar tus pedidos futuros.
                    </p>
                    <div className="space-y-3 pt-4">
                      <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/10">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center">
                            <CreditCard size={20} />
                          </div>
                          <div>
                            <p className="font-bold text-sm">Bizum / Transferencia</p>
                            <p className="text-[10px] text-zinc-500 uppercase">Predeterminado</p>
                          </div>
                        </div>
                        <div className="w-2 h-2 bg-emerald-400 rounded-full shadow-[0_0_10px_rgba(52,211,153,0.5)]" />
                      </div>
                    </div>
                  </div>
                  <div className="absolute -bottom-12 -right-12 w-48 h-48 bg-emerald-500/10 blur-3xl rounded-full" />
                </div>

                <div className="bg-white p-6 rounded-3xl border border-zinc-200 space-y-4">
                  <h4 className="font-bold text-zinc-900 flex items-center gap-2">
                    <AlertCircle size={18} className="text-amber-500" />
                    Información de Seguridad
                  </h4>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    Tus datos están protegidos y solo se utilizan para gestionar tus pedidos y entregas de suministros.
                  </p>
                </div>
              </div>
            </div>
          </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-zinc-900 mb-4"></div>
              <p className="text-zinc-500">Cargando perfil...</p>
            </div>
          )
        )}

        {view === 'favorites' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl font-bold text-zinc-900">Mis Favoritos</h2>
                <p className="text-zinc-500">Tus productos más utilizados para un acceso rápido.</p>
              </div>
              <button 
                onClick={() => setView('catalog')}
                className="px-4 py-2 text-sm font-bold text-zinc-600 hover:text-zinc-900 transition-colors flex items-center gap-2"
              >
                <ChevronRight size={16} className="rotate-180" />
                Volver al Catálogo
              </button>
            </div>

            {favorites.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-3xl p-12 text-center space-y-4">
                <div className="w-20 h-20 bg-zinc-50 rounded-full flex items-center justify-center mx-auto text-zinc-300">
                  <Heart size={40} />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-zinc-900">Aún no tienes favoritos</h3>
                  <p className="text-zinc-500 max-w-xs mx-auto">Marca con un corazón los productos que más usas para encontrarlos aquí rápidamente.</p>
                </div>
                <button 
                  onClick={() => setView('catalog')}
                  className="px-8 py-3 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                >
                  Explorar Catálogo
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {products.filter(p => favorites.includes(p.id)).map(product => (
                  <motion.div 
                    layout
                    key={product.id}
                    className="group bg-white border border-zinc-200 rounded-2xl overflow-hidden hover:shadow-xl hover:shadow-zinc-200/50 transition-all duration-300"
                  >
                    <div 
                      className="aspect-square overflow-hidden bg-zinc-100 relative cursor-pointer"
                      onClick={() => openProductSheet(product)}
                    >
                      <img 
                        src={product.image || null} 
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute top-3 left-3">
                        <span className="px-2 py-1 bg-white/90 backdrop-blur-sm rounded-lg text-[10px] font-bold uppercase tracking-wider text-zinc-600 border border-zinc-200">
                          {product.category}
                        </span>
                      </div>
                      <div className="absolute top-3 right-3">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(product.id);
                          }}
                          className="p-2 rounded-xl backdrop-blur-md bg-red-500 text-white shadow-lg shadow-red-500/20 transition-all"
                        >
                          <Heart size={18} className="fill-current" />
                        </button>
                      </div>
                    </div>
                    <div className="p-5 space-y-4">
                      <div>
                        <h3 className="font-semibold text-zinc-900 leading-tight">{product.name}</h3>
                        <p className="text-xs text-zinc-500 mt-1">{product.unit}</p>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="text-lg font-bold text-zinc-900">
                          {product.price.toFixed(2)}€
                        </div>
                        <button 
                          onClick={() => addToCart(product)}
                          className="p-2 bg-zinc-900 text-white rounded-xl hover:bg-zinc-800 transition-colors shadow-lg shadow-zinc-900/10"
                        >
                          <Plus size={20} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'history' && (
          <div className="space-y-6 max-w-3xl mx-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">{isAdmin ? 'Gestión de Pedidos' : 'Historial de Pedidos'}</h2>
              <button 
                onClick={() => setView('catalog')}
                className="text-sm font-medium text-zinc-500 hover:text-zinc-900 flex items-center gap-1"
              >
                Volver al catálogo <ChevronRight size={16} />
              </button>
            </div>

            {orders.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center space-y-4">
                <div className="w-16 h-16 bg-zinc-100 rounded-full flex items-center justify-center mx-auto text-zinc-400">
                  <History size={32} />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-lg">No hay pedidos aún</h3>
                  <p className="text-zinc-500">Tus pedidos aparecerán aquí una vez que realices el primero.</p>
                </div>
                <button 
                  onClick={() => setView('catalog')}
                  className="px-6 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-colors"
                >
                  Empezar a comprar
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map(order => (
                  <div key={order.id} className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-1">Pedido #{order.id}</div>
                        <div className="text-sm text-zinc-600">{new Date(order.date).toLocaleDateString('es-ES', { dateStyle: 'long' })}</div>
                        {isAdmin && <div className="text-sm font-bold text-zinc-900 mt-1">Cliente: {order.clientName}</div>}
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span className={`px-3 py-1 text-xs font-bold rounded-full border flex items-center gap-1 ${getStatusInfo(order.status).color} border-current/10`}>
                          {getStatusInfo(order.status).icon}
                          {getStatusInfo(order.status).label}
                        </span>
                        <div className="text-lg font-bold">{order.total.toFixed(2)}€</div>
                        {isAdmin && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {['received', 'preparing', 'shipped', 'out_for_delivery', 'delivered'].map(s => (
                              <button 
                                key={s}
                                onClick={() => updateOrderStatus(order.id, s)}
                                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-all ${
                                  order.status === s 
                                    ? 'bg-zinc-900 text-white' 
                                    : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200'
                                }`}
                              >
                                {getStatusInfo(s).label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="border-t border-zinc-100 pt-4 flex flex-col md:flex-row justify-between gap-4">
                      <div className="flex flex-wrap gap-2">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="flex flex-col gap-1 px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl">
                            <span className="text-xs font-bold text-zinc-900">
                              {item.quantity}x {item.name}
                            </span>
                            {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {Object.entries(item.selectedVariants).map(([name, value]) => (
                                  <span key={name} className="text-[9px] text-zinc-500 bg-white px-1 rounded border border-zinc-200">
                                    {name}: {value}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Envío y Pago</p>
                        <p className="text-xs text-zinc-600">{order.deliveryAddress}</p>
                        <p className="text-xs font-bold text-zinc-900 uppercase">{order.paymentMethod}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'admin' && isAdmin && adminSubView === 'dashboard' && stats && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600">
                    <TrendingUp size={24} />
                  </div>
                  <span className="flex items-center gap-1 text-emerald-600 text-xs font-bold bg-emerald-50 px-2 py-1 rounded-lg">
                    <ArrowUpRight size={14} /> +12%
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Ventas Totales</p>
                  <p className="text-3xl font-bold text-zinc-900">{stats.totalSales.toFixed(2)}€</p>
                </div>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-600">
                    <Clock size={24} />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Pedidos Pendientes</p>
                  <p className="text-3xl font-bold text-zinc-900">{stats.pendingOrders}</p>
                </div>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center text-red-600">
                    <CreditCard size={24} />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Pagos Pendientes</p>
                  <p className="text-3xl font-bold text-zinc-900">{stats.pendingPayments.toFixed(2)}€</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm space-y-6">
                <h3 className="text-xl font-bold text-zinc-900">Productos Más Vendidos</h3>
                <div className="space-y-4">
                  {stats.productSales.map(([name, qty]: any) => (
                    <div key={name} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-zinc-50 rounded-xl flex items-center justify-center text-zinc-400">
                          <Box size={20} />
                        </div>
                        <span className="font-bold text-zinc-900">{name}</span>
                      </div>
                      <span className="px-3 py-1 bg-zinc-100 rounded-lg text-sm font-bold text-zinc-600">{qty} uds</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-zinc-900 p-8 rounded-3xl text-white relative overflow-hidden">
                <div className="relative z-10 space-y-4">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <Sparkles size={20} />
                    <span className="text-xs font-bold uppercase tracking-widest">IA Insights</span>
                  </div>
                  <h3 className="text-2xl font-bold">Resumen de Negocio</h3>
                  <p className="text-zinc-400 leading-relaxed">
                    Tus ventas han aumentado un 12% este mes. El producto más demandado es "{stats.productSales[0]?.[0]}". 
                    Tienes {stats.pendingPayments.toFixed(2)}€ pendientes de cobro, te recomendamos revisar la sección de pagos.
                  </p>
                </div>
                <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 blur-3xl rounded-full" />
              </div>
            </div>
          </div>
        )}

        {view === 'admin' && isAdmin && adminSubView === 'products' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl font-bold text-zinc-900">Catálogo de Productos</h2>
                <p className="text-zinc-500">Gestiona los artículos disponibles para tus clientes.</p>
              </div>
              <button 
                onClick={() => {
                  setEditingProduct({});
                  setIsProductModalOpen(true);
                }}
                className="px-6 py-3 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all flex items-center gap-2 shadow-xl shadow-zinc-900/20"
              >
                <Plus size={20} />
                Nuevo Producto
              </button>
            </div>

            <div className="bg-white rounded-3xl border border-zinc-200 overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200">
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Producto</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Categoría</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Precio / Unidad</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {products.map(product => (
                      <tr key={product.id} className="hover:bg-zinc-50/50 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-2xl bg-zinc-100 overflow-hidden border border-zinc-200 flex-shrink-0">
                              {product.image ? (
                                <img src={product.image} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="w-full h-full bg-zinc-100 flex items-center justify-center text-zinc-400">
                                  <ImageIcon size={24} />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-zinc-900 truncate">{product.name}</p>
                              <p className="text-xs text-zinc-500 line-clamp-1">{product.description}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-3 py-1 bg-zinc-100 text-zinc-600 text-[10px] font-bold uppercase tracking-wider rounded-lg border border-zinc-200">
                            {product.category}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-bold text-zinc-900">{product.price.toFixed(2)}€</span>
                            <span className="text-[10px] text-zinc-400 font-medium">{product.unit}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => {
                                setEditingProduct(product);
                                setIsProductModalOpen(true);
                              }}
                              className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl transition-all"
                            >
                              <Edit3 size={18} />
                            </button>
                            <button 
                              onClick={() => {
                                if (confirm('¿Eliminar este producto?')) deleteProduct(product.id);
                              }}
                              className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {view === 'admin' && isAdmin && adminSubView === 'orders' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-zinc-900">Gestión de Pedidos</h2>
                <p className="text-sm text-zinc-500">Controla el flujo de entrega de tus suministros.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4">
              {orders.map(order => (
                <motion.div 
                  layout
                  key={order.id} 
                  className="bg-white border border-zinc-200 rounded-3xl p-6 shadow-sm hover:shadow-md transition-all"
                >
                  <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
                    <div className="flex items-center gap-4">
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${getStatusInfo(order.status).color}`}>
                        {getStatusInfo(order.status, 24).icon}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">#{order.id}</span>
                          <span className="text-xs font-bold text-zinc-900 bg-zinc-100 px-2 py-0.5 rounded-md">{order.clientName}</span>
                        </div>
                        <p className="font-bold text-zinc-900">{new Date(order.date).toLocaleDateString('es-ES', { dateStyle: 'medium' })}</p>
                      </div>
                    </div>

                    <div className="flex-1 w-full lg:w-auto overflow-x-auto no-scrollbar">
                      <div className="flex gap-2">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="flex-shrink-0 px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl text-xs font-medium text-zinc-600 flex flex-col gap-1 min-w-[120px]">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-zinc-900">{item.quantity}x</span> {item.name}
                            </div>
                            {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {Object.entries(item.selectedVariants).map(([name, value]) => (
                                  <span key={name} className="text-[9px] text-zinc-500 bg-white px-1 rounded border border-zinc-200">
                                    {name}: {value}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col lg:flex-row items-center gap-6 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 pt-4 lg:pt-0">
                      <div className="text-right">
                        <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Total</p>
                        <p className="text-xl font-bold text-zinc-900">{order.total.toFixed(2)}€</p>
                      </div>
                      
                      <div className="flex flex-wrap gap-2 justify-end">
                        {['received', 'preparing', 'shipped', 'out_for_delivery', 'delivered'].map(s => (
                          <button 
                            key={s}
                            onClick={() => updateOrderStatus(order.id, s)}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                              order.status === s 
                                ? 'bg-zinc-900 text-white shadow-lg shadow-zinc-900/20' 
                                : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200'
                            }`}
                          >
                            {getStatusInfo(s).label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-6 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Contacto</p>
                      <p className="font-medium text-zinc-900">{order.clientEmail}</p>
                      <p className="text-zinc-500">{order.clientPhone}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Entrega / Facturación</p>
                      <p className="font-medium text-zinc-900">{order.deliveryAddress}</p>
                      {order.billingAddress && <p className="text-zinc-500 text-xs mt-1 italic">Fact: {order.billingAddress}</p>}
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Pago</p>
                      <p className="font-bold text-zinc-900 uppercase">{order.paymentMethod}</p>
                      <p className={`text-xs font-bold ${order.payment_status === 'paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {order.payment_status === 'paid' ? 'PAGADO' : 'PENDIENTE DE COBRO'}
                      </p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {view === 'admin' && isAdmin && adminSubView === 'payments' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-zinc-900">Control de Cobros</h2>
                <p className="text-sm text-zinc-500">Estado financiero de tus ventas.</p>
              </div>
            </div>
            <div className="bg-white rounded-3xl border border-zinc-200 overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200">
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Pedido / Fecha</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Cliente</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Importe</th>
                      <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider text-right">Estado de Pago</th>
                    </tr>
                  </thead>
                <tbody className="divide-y divide-zinc-100">
                  {orders.map(order => (
                    <tr key={order.id} className="hover:bg-zinc-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-bold text-zinc-900">#{order.id}</p>
                        <p className="text-xs text-zinc-500">{new Date(order.date).toLocaleDateString()}</p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-zinc-100 rounded-lg flex items-center justify-center text-zinc-400">
                            <User size={16} />
                          </div>
                          <span className="font-bold text-zinc-900">{order.clientName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-bold text-zinc-900">
                        {order.total.toFixed(2)}€
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button 
                          onClick={() => updatePaymentStatus(order.id, order.payment_status === 'paid' ? 'pending' : 'paid')}
                          className={`px-6 py-2.5 rounded-2xl text-xs font-bold uppercase tracking-widest transition-all border-2 ${
                            order.payment_status === 'paid' 
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100' 
                              : 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
                          }`}
                        >
                          {order.payment_status === 'paid' ? 'Pagado' : 'Pendiente'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
        {view === 'admin' && isAdmin && adminSubView === 'variants' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-zinc-900">Tipos de Variantes</h2>
                <p className="text-sm text-zinc-500">Define los tipos de opciones para tus productos (ej: Grano/Molido, Tamaño).</p>
              </div>
              <button 
                onClick={() => {
                  setEditingVariant({ name: '', options: [] });
                  setIsVariantModalOpen(true);
                }}
                className="px-6 py-3 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-lg shadow-zinc-900/20 flex items-center gap-2"
              >
                <Plus size={18} />
                Nuevo Tipo
              </button>
            </div>

            <div className="p-4 bg-blue-50 border border-blue-100 rounded-3xl flex items-start gap-4">
              <div className="p-3 bg-blue-100 rounded-2xl text-blue-600">
                <Info size={20} />
              </div>
              <div>
                <p className="text-sm font-bold text-blue-900">¿Cómo relacionar Capacidad y Cantidad?</p>
                <p className="text-xs text-blue-700 leading-relaxed mt-1">
                  Aquí solo defines los nombres de las opciones. Para poner precios específicos a combinaciones (ej: 1L + Caja de 6), 
                  debes ir a <b>Productos</b>, editar el producto y usar la <b>"Tabla de Precios Combinados"</b> que aparece al final.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {variantTypes.map(vt => (
                <div key={vt.id} className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm space-y-4">
                  <div className="flex justify-between items-start">
                    <h3 className="font-bold text-lg text-zinc-900">{vt.name}</h3>
                    <div className="flex gap-1">
                      <button 
                        onClick={() => {
                          setEditingVariant(vt);
                          setIsVariantModalOpen(true);
                        }}
                        className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg transition-all"
                      >
                        <Edit3 size={16} />
                      </button>
                      <button 
                        onClick={() => deleteVariantType(vt.id)}
                        className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {vt.options?.map(opt => (
                      <span key={opt} className="px-3 py-1 bg-zinc-100 rounded-lg text-xs font-bold text-zinc-600">
                        {opt}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {view === 'admin' && isAdmin && adminSubView === 'redesign' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-zinc-900">Personalización de la App</h2>
                <p className="text-sm text-zinc-500">Ajusta la apariencia y los textos de tu tienda.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Text Settings */}
              <div className="bg-white p-8 rounded-[32px] border border-zinc-200 shadow-sm space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-zinc-100 rounded-xl text-zinc-900">
                    <Type size={20} />
                  </div>
                  <h3 className="font-bold text-lg">Textos y Contenido</h3>
                </div>
                
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre de la Aplicación</label>
                    <input 
                      value={settings.app_name}
                      onChange={e => setSettings(prev => ({ ...prev, app_name: e.target.value }))}
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Descripción Corta</label>
                    <input 
                      value={settings.app_description}
                      onChange={e => setSettings(prev => ({ ...prev, app_description: e.target.value }))}
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Título Hero (Banner)</label>
                    <input 
                      value={settings.hero_title}
                      onChange={e => setSettings(prev => ({ ...prev, hero_title: e.target.value }))}
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Subtítulo Hero</label>
                    <textarea 
                      value={settings.hero_subtitle}
                      onChange={e => setSettings(prev => ({ ...prev, hero_subtitle: e.target.value }))}
                      rows={2}
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all resize-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">URL del Banner</label>
                    <input 
                      value={settings.banner_url}
                      onChange={e => setSettings(prev => ({ ...prev, banner_url: e.target.value }))}
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    />
                  </div>
                  
                  <div className="pt-4 border-t border-zinc-100 space-y-4">
                    <div className="flex items-center gap-2 text-zinc-900 font-bold mb-2">
                      <Truck size={18} />
                      <span>Configuración de Envío</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Envío Gratis desde (€)</label>
                        <input 
                          type="number"
                          value={settings.shipping_threshold}
                          onChange={e => setSettings(prev => ({ ...prev, shipping_threshold: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Coste de Envío (€)</label>
                        <input 
                          type="number"
                          value={settings.shipping_cost}
                          onChange={e => setSettings(prev => ({ ...prev, shipping_cost: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <button 
                    onClick={saveSettings}
                    className="w-full py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </div>

              {/* Categories Management */}
              <div className="bg-white p-8 rounded-[32px] border border-zinc-200 shadow-sm space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-zinc-100 rounded-xl text-zinc-900">
                    <Box size={20} />
                  </div>
                  <h3 className="font-bold text-lg">Categorías de Productos</h3>
                </div>

                <div className="space-y-4">
                  <div className="flex gap-2">
                    <input 
                      placeholder="Nueva categoría..."
                      value={newCategoryName}
                      onChange={e => setNewCategoryName(e.target.value)}
                      className="flex-1 px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    />
                    <button 
                      onClick={addCategory}
                      className="px-6 py-3 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Añadir
                    </button>
                  </div>

                  <div className="space-y-2">
                    {categories.map(cat => (
                      <div key={cat.id} className="flex items-center justify-between p-4 bg-zinc-50 rounded-2xl border border-zinc-100 group">
                        <span className="font-bold text-zinc-900">{cat.name}</span>
                        <button 
                          onClick={() => deleteCategory(cat.id)}
                          className="p-2 text-zinc-400 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Cart Sidebar */}
      <AnimatePresence>
        {isCartOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartOpen(false)}
              className="fixed inset-0 bg-zinc-900/40 backdrop-blur-sm z-50"
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl z-50 flex flex-col"
            >
              <div className="p-6 border-b border-zinc-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {checkoutStep === 'cart' && <ShoppingBag size={20} />}
                  {checkoutStep === 'details' && <ClipboardList size={20} />}
                  {checkoutStep === 'payment' && <CreditCard size={20} />}
                  {checkoutStep === 'success' && <CheckCircle2 size={20} className="text-emerald-500" />}
                  <h2 className="font-bold text-lg">
                    {checkoutStep === 'cart' && 'Tu Carrito'}
                    {checkoutStep === 'details' && 'Datos de Envío'}
                    {checkoutStep === 'payment' && 'Método de Pago'}
                    {checkoutStep === 'success' && '¡Pedido Recibido!'}
                  </h2>
                </div>
                <button 
                  onClick={() => {
                    setIsCartOpen(false);
                    if (checkoutStep === 'success') {
                      setCheckoutStep('cart');
                    }
                  }} 
                  className="p-2 hover:bg-zinc-100 rounded-lg transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {checkoutStep === 'cart' && (
                  <>
                    {cart.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-4 text-zinc-400">
                        <Package size={48} strokeWidth={1} />
                        <p>Tu carrito está vacío</p>
                      </div>
                    ) : (
                      cart.map(item => (
                        <div key={item.cartId} className="flex gap-4">
                          <div className="w-20 h-20 bg-zinc-100 rounded-xl overflow-hidden flex-shrink-0">
                            {item.image ? (
                              <img src={item.image} alt={item.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <div className="w-full h-full bg-zinc-100 flex items-center justify-center text-zinc-400">
                                <Box size={20} />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 space-y-2">
                            <div className="flex justify-between items-start">
                              <div>
                                <h4 className="font-semibold text-sm leading-tight">{item.name}</h4>
                                {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {Object.entries(item.selectedVariants).map(([name, value]) => (
                                      <span key={name} className="text-[10px] bg-zinc-100 text-zinc-500 px-1.5 py-0.5 rounded-md border border-zinc-200">
                                        {name}: {value}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <button 
                                onClick={() => updateQuantity(item.cartId, -item.quantity)}
                                className="text-zinc-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3 bg-zinc-50 rounded-lg p-1 border border-zinc-100">
                                <button 
                                  onClick={() => updateQuantity(item.cartId, -1)}
                                  className="w-6 h-6 flex items-center justify-center hover:bg-white rounded-md transition-colors"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="text-sm font-bold w-4 text-center">{item.quantity}</span>
                                <button 
                                  onClick={() => updateQuantity(item.cartId, 1)}
                                  className="w-6 h-6 flex items-center justify-center hover:bg-white rounded-md transition-colors"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                              <div className="font-bold text-sm">{(item.price * item.quantity).toFixed(2)}€</div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}

                {checkoutStep === 'details' && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre Completo *</label>
                      <input 
                        type="text" 
                        value={checkoutData.clientName}
                        onChange={e => setCheckoutData(prev => ({ ...prev, clientName: e.target.value }))}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                        placeholder="Ej: Juan Pérez"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Email *</label>
                        <input 
                          type="email" 
                          value={checkoutData.clientEmail}
                          onChange={e => setCheckoutData(prev => ({ ...prev, clientEmail: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                          placeholder="juan@ejemplo.com"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Teléfono *</label>
                        <input 
                          type="tel" 
                          value={checkoutData.clientPhone}
                          onChange={e => setCheckoutData(prev => ({ ...prev, clientPhone: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                          placeholder="+34 600 000 000"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Dirección de Entrega *</label>
                      <textarea 
                        value={checkoutData.deliveryAddress}
                        onChange={e => setCheckoutData(prev => ({ ...prev, deliveryAddress: e.target.value }))}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all h-24 resize-none"
                        placeholder="Calle, Número, Piso, Ciudad, CP"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Datos de Facturación (Opcional)</label>
                      <textarea 
                        value={checkoutData.billingAddress}
                        onChange={e => setCheckoutData(prev => ({ ...prev, billingAddress: e.target.value }))}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all h-24 resize-none"
                        placeholder="CIF/NIF, Razón Social, Dirección Fiscal"
                      />
                    </div>
                  </div>
                )}

                {checkoutStep === 'payment' && (
                  <div className="space-y-4">
                    <button 
                      onClick={() => setCheckoutData(prev => ({ ...prev, paymentMethod: 'paypal' }))}
                      className={`w-full p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between ${
                        checkoutData.paymentMethod === 'paypal' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-100 hover:border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center">
                          <CreditCard size={20} />
                        </div>
                        <div>
                          <p className="font-bold">PayPal</p>
                          <p className="text-sm text-zinc-500">Paga de forma segura con tu cuenta PayPal</p>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                        checkoutData.paymentMethod === 'paypal' ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-200'
                      }`}>
                        {checkoutData.paymentMethod === 'paypal' && <CheckCircle2 size={14} className="text-white" />}
                      </div>
                    </button>

                    <button 
                      onClick={() => setCheckoutData(prev => ({ ...prev, paymentMethod: 'card' }))}
                      className={`w-full p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between ${
                        checkoutData.paymentMethod === 'card' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-100 hover:border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-zinc-50 text-zinc-600 rounded-xl flex items-center justify-center">
                          <CreditCard size={20} />
                        </div>
                        <div>
                          <p className="font-bold">Tarjeta de Crédito / Débito</p>
                          <p className="text-sm text-zinc-500">Visa, Mastercard, American Express...</p>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                        checkoutData.paymentMethod === 'card' ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-200'
                      }`}>
                        {checkoutData.paymentMethod === 'card' && <CheckCircle2 size={14} className="text-white" />}
                      </div>
                    </button>

                    <button 
                      onClick={() => setCheckoutData(prev => ({ ...prev, paymentMethod: 'bizum' }))}
                      className={`w-full p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between ${
                        checkoutData.paymentMethod === 'bizum' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-100 hover:border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
                          <Sparkles size={20} />
                        </div>
                        <div>
                          <p className="font-bold">Bizum</p>
                          <p className="text-sm text-zinc-500">+34 621 37 79 01</p>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                        checkoutData.paymentMethod === 'bizum' ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-200'
                      }`}>
                        {checkoutData.paymentMethod === 'bizum' && <CheckCircle2 size={14} className="text-white" />}
                      </div>
                    </button>

                    <button 
                      onClick={() => setCheckoutData(prev => ({ ...prev, paymentMethod: 'transfer' }))}
                      className={`w-full p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between ${
                        checkoutData.paymentMethod === 'transfer' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-100 hover:border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-zinc-50 text-zinc-600 rounded-xl flex items-center justify-center">
                          <Building2 size={20} />
                        </div>
                        <div>
                          <p className="font-bold">Transferencia Bancaria</p>
                          <p className="text-xs text-zinc-500 break-all">ES44 0049 2404 7321 1424 2621</p>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                        checkoutData.paymentMethod === 'transfer' ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-200'
                      }`}>
                        {checkoutData.paymentMethod === 'transfer' && <CheckCircle2 size={14} className="text-white" />}
                      </div>
                    </button>

                    <button 
                      onClick={() => setCheckoutData(prev => ({ ...prev, paymentMethod: 'cod' }))}
                      className={`w-full p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between ${
                        checkoutData.paymentMethod === 'cod' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-100 hover:border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-orange-50 text-orange-600 rounded-xl flex items-center justify-center">
                          <Truck size={20} />
                        </div>
                        <div>
                          <p className="font-bold">Contrareembolso</p>
                          <p className="text-sm text-zinc-500">Paga al recibir tu pedido</p>
                        </div>
                      </div>
                      <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                        checkoutData.paymentMethod === 'cod' ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-200'
                      }`}>
                        {checkoutData.paymentMethod === 'cod' && <CheckCircle2 size={14} className="text-white" />}
                      </div>
                    </button>
                  </div>
                )}

                {checkoutStep === 'success' && (
                  <div className="h-full flex flex-col items-center justify-center text-center space-y-6">
                    <div className="w-20 h-20 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center">
                      <CheckCircle2 size={40} />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-xl font-bold">¡Gracias por tu pedido!</h3>
                      <p className="text-zinc-500">Hemos recibido tu solicitud y estamos procesándola. Recibirás una notificación pronto.</p>
                    </div>
                    <button 
                      onClick={() => {
                        setIsCartOpen(false);
                        setCheckoutStep('cart');
                        setView('history');
                      }}
                      className="px-8 py-3 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Ver mis pedidos
                    </button>
                  </div>
                )}
              </div>

              {cart.length > 0 && checkoutStep !== 'success' && (() => {
                const threshold = parseFloat(settings.shipping_threshold || '30');
                const shipping = cartTotal >= threshold ? 0 : parseFloat(settings.shipping_cost || '2.95');
                const total = cartTotal + shipping;
                
                return (
                  <div className="p-6 border-t border-zinc-100 space-y-4 bg-zinc-50/50">
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm text-zinc-500">
                        <span>Subtotal</span>
                        <span>{cartTotal.toFixed(2)}€</span>
                      </div>
                      <div className="flex justify-between text-sm text-zinc-500">
                        <span>Envío</span>
                        {shipping === 0 ? (
                          <span className="text-emerald-600 font-medium">Gratis</span>
                        ) : (
                          <span>{shipping.toFixed(2)}€</span>
                        )}
                      </div>
                      {shipping > 0 && (
                        <p className="text-[10px] text-zinc-400 italic">
                          Envío gratis en pedidos superiores a {threshold}€
                        </p>
                      )}
                      <div className="flex justify-between text-lg font-bold pt-2 border-t border-zinc-200">
                        <span>Total</span>
                        <span>{total.toFixed(2)}€</span>
                      </div>
                    </div>
                    
                    <div className="flex gap-3">
                      {checkoutStep !== 'cart' && (
                        <button 
                          onClick={() => setCheckoutStep(checkoutStep === 'payment' ? 'details' : 'cart')}
                          className="flex-1 py-4 bg-white border border-zinc-200 text-zinc-900 rounded-2xl font-bold hover:bg-zinc-50 transition-all"
                        >
                          Atrás
                        </button>
                      )}
                      
                      {checkoutStep === 'payment' && (checkoutData.paymentMethod === 'paypal' || checkoutData.paymentMethod === 'card') && paypalClientId ? (
                        <div className="flex-[2]">
                          <PayPalScriptProvider 
                            key={`${paypalClientId}-${checkoutData.paymentMethod}`}
                            options={{ 
                              "clientId": paypalClientId, 
                              currency: "EUR", 
                              components: "buttons",
                              intent: "capture"
                            }}
                          >
                            <PayPalButtons 
                              style={{ 
                                layout: "horizontal",
                                color: "black",
                                shape: "rect",
                                label: "pay",
                                height: 54,
                                tagline: false
                              }}
                              fundingSource={checkoutData.paymentMethod === 'card' ? 'card' : 'paypal'}
                              createOrder={async () => {
                                try {
                                  const response = await fetch("/api/paypal/create-order", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ amount: total.toFixed(2) }),
                                  });
                                  if (!response.ok) {
                                    const errorData = await response.json();
                                    throw new Error(errorData.error || "Error al crear el pedido");
                                  }
                                  const order = await response.json();
                                  return order.id;
                                } catch (e: any) {
                                  addToast(e.message || "Error al iniciar el pago", "error");
                                  throw e;
                                }
                              }}
                              onApprove={async (data) => {
                                try {
                                  const response = await fetch("/api/paypal/capture-order", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ orderId: data.orderID }),
                                  });
                                  if (!response.ok) {
                                    const errorData = await response.json();
                                    throw new Error(errorData.error || "Error al capturar el pago");
                                  }
                                  const details = await response.json();
                                  if (details.status === 'COMPLETED') {
                                    await finalizeOrder('paid');
                                  } else {
                                    addToast("El pago no se ha completado", "error");
                                  }
                                } catch (e: any) {
                                  addToast(e.message || "Error al procesar el pago", "error");
                                }
                              }}
                              onError={(err) => {
                                console.error("PayPal SDK error:", err);
                                addToast("Error en el sistema de pagos. Inténtalo de nuevo.", "error");
                              }}
                            />
                          </PayPalScriptProvider>
                        </div>
                      ) : (
                        <button 
                          onClick={checkout}
                          className="flex-[2] py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 active:scale-[0.98] flex items-center justify-center gap-2"
                        >
                          {checkoutStep === 'cart' && 'Continuar'}
                          {checkoutStep === 'details' && 'Elegir Pago'}
                          {checkoutStep === 'payment' && `Pagar ${total.toFixed(2)}€`}
                          <ChevronRight size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Variant Selection Modal */}
      <AnimatePresence>
        {selectingProduct && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectingProduct(null)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-white rounded-[32px] shadow-2xl overflow-hidden"
            >
              <div className="flex flex-col md:flex-row h-full max-h-[90vh] overflow-y-auto md:overflow-hidden">
                {/* Product Image */}
                <div className="w-full md:w-1/2 h-64 md:h-auto bg-zinc-100 relative">
                  {selectingProduct.image ? (
                    <img 
                      src={selectingProduct.image} 
                      alt={selectingProduct.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-400">
                      <ImageIcon size={64} />
                    </div>
                  )}
                  <button 
                    onClick={() => setSelectingProduct(null)}
                    className="absolute top-4 left-4 p-2 bg-white/90 backdrop-blur-sm rounded-full text-zinc-900 shadow-lg md:hidden"
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Product Info */}
                <div className="w-full md:w-1/2 flex flex-col p-6 md:p-8">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <span className="px-2 py-1 bg-zinc-100 text-zinc-600 text-[10px] font-bold uppercase tracking-wider rounded-lg border border-zinc-200 mb-2 inline-block">
                        {selectingProduct.category}
                      </span>
                      <h3 className="text-2xl font-bold text-zinc-900 leading-tight">{selectingProduct.name}</h3>
                      <p className="text-sm text-zinc-500 mt-1">{selectingProduct.unit}</p>
                    </div>
                    <button 
                      onClick={() => setSelectingProduct(null)}
                      className="p-2 hover:bg-zinc-100 rounded-full transition-colors hidden md:block"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-6 pr-2 custom-scrollbar">
                    {selectingProduct.description && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Descripción</h4>
                        <p className="text-zinc-600 text-sm leading-relaxed">
                          {selectingProduct.description}
                        </p>
                      </div>
                    )}

                    {selectingProduct.variants && selectingProduct.variants.length > 0 && (
                      <div className="space-y-6">
                        {/* Simple Variants (No Options) */}
                        {(() => {
                          const simpleVariants = selectingProduct.variants.filter(v => !v.options || v.options.length === 0);
                          if (simpleVariants.length > 0) {
                            return (
                              <div className="space-y-3">
                                <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Seleccione una opción</label>
                                <div className="flex flex-wrap gap-2">
                                  {simpleVariants.map((variant, index) => {
                                    const isSelected = selectedVariants['Variante'] === variant.name;
                                    
                                    // Price calculation for button label
                                    let displayPrice = "";
                                    let isOutOfStock = false;
                                    let isDisabled = false;
                                    
                                    if (selectingProduct.combinations && selectingProduct.combinations.length > 0) {
                                      const tempSelections = { ...selectedVariants, 'Variante': variant.name };
                                      const combo = selectingProduct.combinations.find(c => 
                                        Object.entries(tempSelections).every(([k, v]) => !v || c.selections[k] === v)
                                      );
                                      if (combo) {
                                        displayPrice = `${combo.price.toFixed(2)}€`;
                                        isOutOfStock = combo.stock !== undefined && combo.stock <= 0;
                                        isDisabled = combo.enabled === false;
                                      }
                                    } else if (variant.price !== undefined && variant.price !== selectingProduct.price) {
                                      displayPrice = `${variant.price.toFixed(2)}€`;
                                    }

                                    return (
                                      <button 
                                        key={index}
                                        disabled={isDisabled}
                                        onClick={() => setSelectedVariants(prev => ({ ...prev, 'Variante': variant.name }))}
                                        className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border ${
                                          isSelected 
                                            ? 'bg-zinc-900 text-white border-zinc-900 shadow-lg shadow-zinc-900/20' 
                                            : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-zinc-300'
                                        } ${isDisabled ? 'opacity-30 cursor-not-allowed grayscale' : ''}`}
                                      >
                                        <div className="flex flex-col items-start">
                                          <span className="flex items-center gap-1">
                                            {variant.name}
                                            {isOutOfStock && <span className="text-[8px] bg-red-100 text-red-600 px-1 rounded">Agotado</span>}
                                          </span>
                                          {displayPrice && (
                                            <span className="text-[10px] opacity-70">{displayPrice}</span>
                                          )}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {/* Complex Variants (With Options) */}
                        {selectingProduct.variants.filter(v => v.options && v.options.length > 0).map((variant, vIndex) => (
                          <div key={vIndex} className="space-y-3">
                            <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">{variant.name}</label>
                            <div className="flex flex-wrap gap-2">
                              {variant.options?.map((option, oIndex) => {
                                const isSelected = selectedVariants[variant.name] === option;
                                
                                // Price calculation for button label
                                let displayPrice = "";
                                let isOutOfStock = false;
                                let isDisabled = false;

                                if (selectingProduct.combinations && selectingProduct.combinations.length > 0) {
                                  const tempSelections = { ...selectedVariants, [variant.name]: option };
                                  const combo = selectingProduct.combinations.find(c => 
                                    Object.entries(tempSelections).every(([k, v]) => !v || c.selections[k] === v)
                                  );
                                  if (combo) {
                                    displayPrice = `${combo.price.toFixed(2)}€`;
                                    isOutOfStock = combo.stock !== undefined && combo.stock <= 0;
                                    isDisabled = combo.enabled === false;
                                  }
                                } else if (variant.optionPrices?.[option] !== undefined && variant.optionPrices[option] !== 0) {
                                  displayPrice = `${variant.optionPrices[option] > 0 ? '+' : ''}${variant.optionPrices[option].toFixed(2)}€`;
                                }

                                return (
                                  <button 
                                    key={oIndex}
                                    disabled={isDisabled}
                                    onClick={() => setSelectedVariants(prev => ({ ...prev, [variant.name]: option }))}
                                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border ${
                                      isSelected 
                                        ? 'bg-zinc-900 text-white border-zinc-900 shadow-lg shadow-zinc-900/20' 
                                        : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:border-zinc-300'
                                    } ${isDisabled ? 'opacity-30 cursor-not-allowed grayscale' : ''}`}
                                  >
                                    <div className="flex flex-col items-start">
                                      <span className="flex items-center gap-1">
                                        {option}
                                        {isOutOfStock && <span className="text-[8px] bg-red-100 text-red-600 px-1 rounded">Agotado</span>}
                                      </span>
                                      {displayPrice && (
                                        <span className="text-[10px] opacity-70">{displayPrice}</span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Related Products */}
                    {products.filter(p => p.category === selectingProduct.category && p.id !== selectingProduct.id).length > 0 && (
                      <div className="pt-6 border-t border-zinc-100 space-y-4">
                        <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Productos Relacionados</h4>
                        <div className="grid grid-cols-2 gap-3">
                          {products
                            .filter(p => p.category === selectingProduct.category && p.id !== selectingProduct.id)
                            .slice(0, 4)
                            .map(related => (
                              <button
                                key={related.id}
                                onClick={() => openProductSheet(related)}
                                className="flex items-center gap-3 p-2 rounded-2xl hover:bg-zinc-50 transition-colors border border-transparent hover:border-zinc-100 text-left group"
                              >
                                <div className="w-12 h-12 rounded-xl bg-zinc-100 overflow-hidden flex-shrink-0">
                                  {related.image ? (
                                    <img src={related.image} className="w-full h-full object-cover group-hover:scale-110 transition-transform" referrerPolicy="no-referrer" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-zinc-400">
                                      <ImageIcon size={16} />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-zinc-900 truncate">{related.name}</p>
                                  <p className="text-[10px] text-zinc-500">{related.price.toFixed(2)}€</p>
                                </div>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-8 pt-6 border-t border-zinc-100 flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      {(() => {
                        let finalPrice = selectingProduct.price;
                        let originalPrice = selectingProduct.price;
                        let currentCombo = null;

                        if (selectedVariants && selectingProduct.combinations && selectingProduct.combinations.length > 0) {
                          currentCombo = selectingProduct.combinations.find(c => 
                            Object.entries(selectedVariants).every(([k, v]) => c.selections[k] === v)
                          );
                          if (currentCombo) {
                            finalPrice = currentCombo.price;
                            originalPrice = currentCombo.originalPrice || currentCombo.price;
                          }
                        } else {
                          // Simple variants (replace)
                          if (selectedVariants['Variante']) {
                            const variant = selectingProduct.variants?.find(v => v.name === selectedVariants['Variante']);
                            if (variant && variant.price !== undefined) {
                              finalPrice = variant.price;
                            }
                          }
                          // Complex variants (add)
                          selectingProduct.variants?.forEach(v => {
                            if (v.options && v.options.length > 0 && selectedVariants[v.name]) {
                              const opt = selectedVariants[v.name];
                              if (v.optionPrices?.[opt] !== undefined) {
                                finalPrice += v.optionPrices[opt];
                              }
                            }
                          });
                          originalPrice = finalPrice;
                        }

                        const hasDiscount = originalPrice > finalPrice;

                        return (
                          <>
                            {hasDiscount && (
                              <span className="text-xs text-zinc-400 line-through mb-1">
                                {originalPrice.toFixed(2)}€
                              </span>
                            )}
                            <div className="flex items-baseline gap-2">
                              <span className="text-3xl font-bold text-zinc-900">
                                {finalPrice.toFixed(2)}€
                              </span>
                              {currentCombo && currentCombo.stock !== undefined && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${currentCombo.stock > 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                                  {currentCombo.stock > 0 ? `${currentCombo.stock} en stock` : 'Sin stock'}
                                </span>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    <button 
                      onClick={() => addToCart(selectingProduct, selectedVariants)}
                      disabled={Object.values(selectedVariants).some(v => v === '')}
                      className={`flex-1 py-4 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 ${
                        Object.values(selectedVariants).some(v => v === '')
                          ? 'bg-zinc-100 text-zinc-400 cursor-not-allowed'
                          : 'bg-zinc-900 text-white hover:bg-zinc-800 shadow-xl shadow-zinc-900/20'
                      }`}
                    >
                      <Plus size={20} />
                      Añadir al Carrito
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Added Product Confirmation Modal */}
      <AnimatePresence>
        {addedProduct && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAddedProduct(null)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[32px] shadow-2xl p-8 text-center space-y-6"
            >
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 size={40} />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-bold text-zinc-900">¡Añadido al Carrito!</h3>
                <p className="text-zinc-500">
                  <span className="font-bold text-zinc-900">{addedProduct.name}</span> se ha añadido correctamente a tu pedido.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                <button 
                  onClick={() => {
                    setAddedProduct(null);
                    setIsCartOpen(true);
                  }}
                  className="w-full py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-900/20 flex items-center justify-center gap-2"
                >
                  <ShoppingBag size={20} />
                  Ver Carrito y Pagar
                </button>
                <button 
                  onClick={() => setAddedProduct(null)}
                  className="w-full py-4 bg-zinc-100 text-zinc-600 rounded-2xl font-bold hover:bg-zinc-200 transition-all"
                >
                  Seguir Comprando
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Variant Modal */}
      <AnimatePresence>
        {isVariantModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsVariantModalOpen(false)}
              className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
                <h3 className="text-xl font-bold text-zinc-900">
                  {editingVariant ? 'Editar Variante' : 'Nueva Variante'}
                </h3>
                <button 
                  onClick={() => setIsVariantModalOpen(false)}
                  className="p-2 hover:bg-white rounded-full transition-colors border border-transparent hover:border-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Nombre de la Variante (ej: Talla, Color) *</label>
                  <input 
                    type="text" 
                    value={editingVariant?.name || ''}
                    onChange={e => setEditingVariant(prev => prev ? { ...prev, name: e.target.value } : { id: '', name: e.target.value, options: [] })}
                    className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                    placeholder="Ej: Talla"
                  />
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Opciones Disponibles *</label>
                    <button 
                      onClick={() => setEditingVariant(prev => {
                        const current = prev || { id: '', name: '', options: [] };
                        return { ...current, options: [...current.options, ''] };
                      })}
                      className="text-xs font-bold text-zinc-900 flex items-center gap-1 hover:underline"
                    >
                      <Plus size={14} /> Añadir Opción
                    </button>
                  </div>
                  
                  <div className="space-y-3">
                    {editingVariant?.options?.map((option, index) => (
                      <div key={index} className="flex gap-2">
                        <input 
                          type="text" 
                          value={option}
                          onChange={e => setEditingVariant(prev => {
                            if (!prev) return prev;
                            const newOptions = [...prev.options];
                            newOptions[index] = e.target.value;
                            return { ...prev, options: newOptions };
                          })}
                          className="flex-1 px-4 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:ring-2 focus:ring-zinc-900 outline-none transition-all text-sm"
                          placeholder={`Opción ${index + 1}`}
                        />
                        <button 
                          onClick={() => setEditingVariant(prev => {
                            if (!prev) return prev;
                            const newOptions = prev.options.filter((_, i) => i !== index);
                            return { ...prev, options: newOptions };
                          })}
                          className="p-2 text-zinc-400 hover:text-red-500 transition-colors"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                    {(!editingVariant?.options || editingVariant.options.length === 0) && (
                      <p className="text-sm text-zinc-400 italic text-center py-4 bg-zinc-50 rounded-xl border border-dashed border-zinc-200">
                        No hay opciones añadidas. Haz clic en "Añadir Opción".
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-6 bg-zinc-50/50 border-t border-zinc-100 flex gap-3">
                <button 
                  onClick={() => setIsVariantModalOpen(false)}
                  className="flex-1 py-3 bg-white border border-zinc-200 text-zinc-900 rounded-xl font-bold hover:bg-zinc-100 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => saveVariantType()}
                  disabled={!editingVariant?.name || editingVariant.options.length === 0}
                  className="flex-1 py-3 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Guardar Variante
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
