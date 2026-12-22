# push-check

Looks for things you don't want on GitHub before they get there: keys, passwords, private files, your e-mail address, your user folder and hidden characters. Needs Node and Git. It works offline and changes nothing.

```
node check.mjs path/to/project             check now
node check.mjs --install path/to/project   check before every push
```

It reads what Git would publish, so ignored files don't count. It also reads commits that aren't on the server yet, because a key stays in the history after you delete it. It never prints the secret itself.

Something is fine? Put it in a file called `.pushcheck-ok`, one per line: `README.md`, `README.md:12` or `docs/`.

It knows common kinds of secrets, not all of them. "Clean" means it found nothing, not that nothing is there. If a key was ever pushed, replace the key.

Test: `node test.mjs`

## License

[MIT](LICENSE): free to use, change and share.
