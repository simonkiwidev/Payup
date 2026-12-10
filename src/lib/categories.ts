import {
  Baby, Banknote, Beer, Bus, Car, Clapperboard, Dumbbell, Fuel, Gift, HeartPulse, Home, type LucideIcon, Plane,
  Receipt, ShoppingBag, ShoppingCart, Smartphone, Ticket, UtensilsCrossed, Wifi, Zap, BedDouble, PawPrint, GraduationCap, Shirt, Wrench,
} from 'lucide-react';

export interface Category {
  id: string;
  label: string;
  icon: LucideIcon;
  keywords: string[];
}

export const CATEGORIES: Category[] = [
  { id: 'general', label: 'General', icon: Receipt, keywords: [] },
  { id: 'food', label: 'Food & drink', icon: UtensilsCrossed, keywords: ['dinner', 'lunch', 'breakfast', 'brunch', 'food', 'restaurant', 'cafe', 'coffee', 'meal', 'pizza', 'sushi', 'burger', 'snack', 'dessert', 'hawker', 'kopi', 'takeaway', 'delivery', 'grab food', 'foodpanda', 'deliveroo', 'bbq', 'supper', 'ramen', 'noodle', 'tea'] },
  { id: 'drinks', label: 'Drinks & nightlife', icon: Beer, keywords: ['beer', 'bar', 'drinks', 'wine', 'cocktail', 'pub', 'club', 'alcohol', 'shots'] },
  { id: 'groceries', label: 'Groceries', icon: ShoppingCart, keywords: ['grocer', 'supermarket', 'ntuc', 'fairprice', 'cold storage', 'market', 'tesco', 'aldi', 'woolworths', 'coles', 'costco', 'milk', 'bread', 'eggs', 'fruit'] },
  { id: 'transport', label: 'Transport', icon: Bus, keywords: ['taxi', 'uber', 'grab', 'gojek', 'cab', 'bus', 'train', 'mrt', 'metro', 'subway', 'ferry', 'tram', 'transport', 'toll', 'ezlink', 'lyft', 'bolt', 'tuk'] },
  { id: 'car', label: 'Car & parking', icon: Car, keywords: ['parking', 'car rental', 'rental car', 'car hire', 'scooter', 'bike'] },
  { id: 'fuel', label: 'Fuel', icon: Fuel, keywords: ['fuel', 'petrol', 'gas station', 'diesel', 'shell', 'esso', 'caltex'] },
  { id: 'flights', label: 'Flights & travel', icon: Plane, keywords: ['flight', 'airfare', 'plane', 'airline', 'scoot', 'jetstar', 'airasia', 'visa', 'luggage', 'baggage'] },
  { id: 'accommodation', label: 'Accommodation', icon: BedDouble, keywords: ['hotel', 'airbnb', 'hostel', 'villa', 'resort', 'accommodation', 'booking', 'lodge', 'motel', 'stay', 'room'] },
  { id: 'entertainment', label: 'Entertainment', icon: Clapperboard, keywords: ['movie', 'cinema', 'film', 'concert', 'show', 'netflix', 'spotify', 'game', 'karaoke', 'museum', 'zoo', 'theme park'] },
  { id: 'activities', label: 'Activities & tickets', icon: Ticket, keywords: ['ticket', 'tour', 'entry', 'admission', 'activity', 'snorkel', 'diving', 'surf', 'hike', 'excursion', 'class'] },
  { id: 'shopping', label: 'Shopping', icon: ShoppingBag, keywords: ['shopping', 'souvenir', 'amazon', 'lazada', 'shopee', 'ikea', 'gift shop', 'mall'] },
  { id: 'clothing', label: 'Clothing', icon: Shirt, keywords: ['clothes', 'shirt', 'shoes', 'dress', 'jacket', 'uniqlo'] },
  { id: 'rent', label: 'Rent & mortgage', icon: Home, keywords: ['rent', 'mortgage', 'lease', 'deposit'] },
  { id: 'utilities', label: 'Utilities', icon: Zap, keywords: ['electric', 'electricity', 'water bill', 'utilities', 'utility', 'gas bill', 'sp group', 'power', 'bill'] },
  { id: 'internet', label: 'Internet & phone', icon: Wifi, keywords: ['internet', 'wifi', 'broadband', 'phone bill', 'mobile', 'sim', 'data', 'singtel', 'starhub', 'm1'] },
  { id: 'household', label: 'Household & repairs', icon: Wrench, keywords: ['cleaning', 'cleaner', 'repair', 'plumber', 'furniture', 'household', 'detergent', 'toilet paper', 'aircon'] },
  { id: 'health', label: 'Health', icon: HeartPulse, keywords: ['doctor', 'pharmacy', 'medicine', 'clinic', 'hospital', 'dentist', 'guardian', 'watsons', 'insurance'] },
  { id: 'sport', label: 'Sport & fitness', icon: Dumbbell, keywords: ['gym', 'sport', 'tennis', 'badminton', 'football', 'golf', 'yoga', 'swim', 'court'] },
  { id: 'gifts', label: 'Gifts', icon: Gift, keywords: ['gift', 'present', 'birthday', 'wedding', 'flowers', 'donation'] },
  { id: 'kids', label: 'Kids', icon: Baby, keywords: ['kids', 'childcare', 'diapers', 'nappies', 'school', 'toys', 'babysit'] },
  { id: 'education', label: 'Education', icon: GraduationCap, keywords: ['course', 'tuition', 'books', 'textbook'] },
  { id: 'pets', label: 'Pets', icon: PawPrint, keywords: ['pet', 'vet', 'dog', 'cat food'] },
  { id: 'tech', label: 'Electronics', icon: Smartphone, keywords: ['electronics', 'charger', 'laptop', 'headphones', 'cable', 'adapter'] },
  { id: 'payment', label: 'Payment', icon: Banknote, keywords: [] },
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id: string | undefined): Category {
  return byId.get(id ?? '') ?? CATEGORIES[0];
}

/** Suggest a category from words in the description. Returns null if nothing matches. */
export function suggestCategory(description: string): string | null {
  const d = ' ' + description.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ') + ' ';
  let best: { id: string; len: number } | null = null;
  for (const c of CATEGORIES) {
    for (const k of c.keywords) {
      // word-start match so "bar" doesn't match "barbecue" but "taxis" matches "taxi"
      if (d.includes(' ' + k)) {
        if (!best || k.length > best.len) best = { id: c.id, len: k.length };
      }
    }
  }
  return best?.id ?? null;
}
