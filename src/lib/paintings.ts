export interface Painting {
  /** Unsplash photo id of the museum's scan. */
  id: string;
  /** Title as the museum lists it. */
  title: string;
  /** Artist, left out when the museum does not name one. */
  artist?: string;
  /** Year or span the work is dated to, left out when undated. */
  date?: string;
  /** Museum that holds the work. */
  museum: string;
}

export const PAINTINGS: Painting[] = [
  {
    id: "photo-1787486432807-f2a89455b82c",
    title: "October in the Marshes",
    artist: "John Frederick Kensett",
    date: "1872",
    museum: "The Metropolitan Museum of Art",
  },
  {
    id: "photo-1703593191680-03d4faa034b3",
    title: "Romantic Landscape",
    artist: "Attributed to Eugen Ruckteschell",
    date: "1850",
    museum: "Art Museum of Estonia",
  },
  {
    id: "photo-1774013655447-0c95a010baa5",
    title: "Chestnut Trees in Bloom",
    artist: "William Henry Holmes",
    museum: "Smithsonian American Art Museum",
  },
  {
    id: "photo-1681238336972-6161627c314a",
    title: "Pelorus Sound, New Zealand",
    artist: "William Baker",
    museum: "Te Papa Tongarewa",
  },
  {
    id: "photo-1700407413528-5814c40b3ad6",
    title: "Italian Landscape with Draftsman",
    date: "1650–1692",
    museum: "Rijksmuseum",
  },
  {
    id: "photo-1685391722227-df9eec0583ec",
    title: "Mount Starr King, Yosemite",
    artist: "Albert Bierstadt",
    date: "1866",
    museum: "The Cleveland Museum of Art",
  },
  {
    id: "photo-1763491905755-185326526e9e",
    title: "Banks of the Seine, Vétheuil",
    artist: "Claude Monet",
    date: "1880",
    museum: "National Gallery of Art",
  },
];
