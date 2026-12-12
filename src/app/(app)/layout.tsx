/**
 * Every signed-in page of the product. The marker switches the document to the product's
 * colours (see globals.css: `:root:has([data-app-theme])`); it adds no box of its own.
 */
export default function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-app-theme className="contents">
      {children}
    </div>
  );
}
