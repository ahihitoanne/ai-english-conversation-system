"use client";
const integrations = [
  { name: "Flutter", file: "flutter", width: 40, height: 50, sdk: "dart" },
  { name: "Svelte", file: "svelte", width: 41, height: 50, sdk: "js" },
  { name: "Vue", file: "vue", width: 53, height: 46, sdk: "js" },
  { name: "React", file: "react", width: 57, height: 51, sdk: "js" },
  { name: "Angular", file: "angular", width: 47, height: 50, sdk: "js" },
];

export default function App() {
  return (
    <main>
      <section className="frontend-integrations" aria-labelledby="integrations-title">
        <div className="wrapper">
          <h2 id="integrations-title">Integrate nicely with your favorite frontend stack</h2>
          <div className="logos-list">
            {integrations.map(({ name, file, width, height, sdk }) => (
              <a
                key={file}
                className="list-item"
                href={`https://github.com/pocketbase/${sdk}-sdk`}
                target="_blank"
                rel="noreferrer noopener"
                aria-label={`${name} SDK`}
              >
                <img
                  src={`/pocketbase/${file}_logo.svg`}
                  alt={`${name} logo`}
                  width={width}
                  height={height}
                />
              </a>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
