// Legacy books without visibility remain public. Unknown values fail closed.
export function isPublicBook(book){return !!book&&(book.visibility===undefined||book.visibility==='public');}
export function visibleBooks(books,admin=false){return admin?books:books.filter(isPublicBook);}
export function normalizeVisibility(value){if(value===undefined)return 'public';if(value==='public'||value==='private')return value;throw Error('Chế độ hiển thị không hợp lệ.');}
export const PRIVATE_HEADERS={'Cache-Control':'private, no-store','Vercel-CDN-Cache-Control':'no-store','CDN-Cache-Control':'no-store','Vary':'Cookie'};
