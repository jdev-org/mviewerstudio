.. _configuration_styler:

Configurer le Styler
====================

Configuration frontend : ``app_conf`` dans ``src/static/config.json``.
Guides utilisateur : :ref:`styler_utilisation` et :doc:`../doc_user/grist`. Connexion et proxys : :doc:`proxy`.

Référentiels Grist
------------------

Emplacement : ``app_conf.grist.grist_referentials``. Noms de colonnes sensibles à la casse, sans traitement spécifique par référentiel.

.. list-table:: Paramètres
   :header-rows: 1
   :widths: 35 65

   * - Paramètre
     - Rôle
   * - ``label``
     - Libellé du sélecteur.
   * - ``layer_url``, ``layer_name``
     - Service WFS et couche avec espace de noms.
   * - ``join_field``
     - Champ WFS comparé au champ Grist sélectionné.
   * - ``join_geom_format``
     - Format des colonnes géométriques de jointure : ``geojson`` (défaut) ou ``wkt``. Aucun choix de format dans l’interface.
   * - ``srs``
     - Projection demandée au WFS et transmise au CSV.
   * - ``geometry_field_name``
     - Colonne géométrique de sortie dans Grist.
   * - ``x_field_name``, ``y_field_name``
     - Colonnes de coordonnées ; activent ensemble la sortie X/Y, pour une géométrie Point.
   * - ``centroide_layer_name``
     - Couche WFS optionnelle de centroïdes.
   * - ``centroid_field_name``
     - Colonne géométrique Grist du support de centroïdes.

Exemple : polygones avec support de centroïdes.

.. code-block:: json

   {
     "label": "Communes",
     "layer_url": "https://sig.example.org/geoserver/GCS",
     "layer_name": "GCS:CONTOURS_COMMUNE_IDF",
     "join_field": "CODE_INSEE",
     "join_geom_format": "geojson",
     "srs": "EPSG:2154",
     "geometry_field_name": "GEOMETRY",
     "centroide_layer_name": "GCS:CENTROIDES_COMMUNE_IDF",
     "centroid_field_name": "geometry_centroid"
   }

Exemple : géométrie écrite en WKT dans Grist.

.. code-block:: json

   {
     "label": "Départements",
     "layer_url": "https://sig.example.org/geoserver/GCS",
     "layer_name": "GCS:CONTOURS_DEPARTEMENT_IDF",
     "join_field": "CODE_INSEE",
     "join_geom_format": "wkt",
     "srs": "EPSG:2154",
     "geometry_field_name": "GEOMETRY"
   }

Exemple : points avec sortie X/Y. ``join_geom_format`` ne modifie pas les coordonnées numériques écrites.

.. code-block:: json

   {
     "label": "Structures",
     "layer_url": "https://sig.example.org/geoserver/GCS",
     "layer_name": "GCS:STRUCTURES",
     "join_field": "CODE_STRUCTURE",
     "srs": "EPSG:2154",
     "x_field_name": "abscisse",
     "y_field_name": "ordonnee"
   }

Règles de configuration
~~~~~~~~~~~~~~~~~~~~~~~

* Sortie géométrique GeoJSON ou WKT : retirer X/Y et renseigner ``geometry_field_name``.
* Le serveur lit ``join_geom_format`` dans le référentiel configuré ; un ancien paramètre ``output_format`` envoyé par le client est ignoré.
* Sans ``join_geom_format``, le format reste ``geojson``. Une valeur autre que ``geojson`` ou ``wkt`` provoque une erreur avant lecture ou écriture dans Grist.
* Aucun nom de colonne par défaut ; configuration incomplète ou noms X/Y identiques : erreur avant lecture Grist.
* La clé GeoJSON ``geometry`` ne désigne pas une colonne Grist. Le champ WFS est décrit par ``DescribeFeatureType`` ;
  ``geometry_field_name`` définit le nom de sortie dans Grist.
* Les centroïdes partagent ``layer_url``, ``join_field``, ``join_geom_format`` et ``srs`` avec le support principal.
* Sans ``centroide_layer_name``, aucun centroïde proposé ou calculé automatiquement.

Colonnes et XML
---------------

Les attributs ``joinReferential``, ``joinMatchingField``, ``joinGeometryField`` et
``joinCentroidField`` décrivent la jointure indépendamment de la source de données.

Les identifiants réels attribués par Grist priment sur les noms demandés ; un champ déjà enregistré dans la couche ou son XML reste prioritaire lors de la préparation du style.

.. list-table:: Correspondance backend / XML
   :header-rows: 1
   :widths: 40 60

   * - Réponse de jointure
     - Attribut XML
   * - ``geometry_field``
     - ``geojsonField`` et ``joinGeometryField`` pour GeoJSON ou WKT.
   * - ``centroid_field``
     - ``joinCentroidField`` après écriture du support.
   * - ``x_field``, ``y_field``
     - ``xfield``, ``yfield``.

Extraits de localisation, à compléter avec l’identifiant, le nom et l’URL CSV :

.. code-block:: xml

   <layer type="csv" geojsonField="GEOMETRY2" joinGeometryField="GEOMETRY2"
          joinReferential="GCS:CONTOURS_COMMUNE_IDF"
          joinMatchingField="code_commune" srs="EPSG:2154" />

   <layer type="csv" xfield="abscisse" yfield="ordonnee"
          joinReferential="GCS:STRUCTURES"
          joinMatchingField="code_structure" srs="EPSG:2154" />

Le nom XML ``geojsonField`` est conservé pour les deux formats : la prévisualisation
et mviewer détectent automatiquement GeoJSON ou WKT dans la colonne indiquée.
La projection appliquée est celle du référentiel (``srs``).

Prévisualisation
----------------

* Les couches WMS sont affichées directement par le service WMS avec le SLD courant
  transmis dans ``SLD_BODY``, sans sauvegarde préalable. Le support sélectionné
  détermine ``LAYERS`` ; le SLD manuel conserve ses options serveur.
* Le cadrage WMS utilise les géométries déjà en cache si disponibles, sinon la vue
  configurée de la carte. Aucun chargement WFS supplémentaire pour cet aperçu.
* Les CSV/Grist conservent le rendu vectoriel local sur un échantillon de données.
* Frontend : ``DATA_PREVIEW_LIMIT = 100`` dans ``js/components/StyleEditor/constants.js`` ; échantillon de la carte et ``MAXFEATURES`` du WFS ``GetFeature``.
* Backend : ``REFERENTIAL_PREVIEW_LIMIT = 100`` dans ``utils/grist_join.py`` ; limite des valeurs de jointure de ``api/grist/refgeo/preview``.
* Maintenir les deux limites cohérentes ; le nombre de résultats d’interrogation de l’application publiée reste indépendant.
* Aperçu en lecture seule ; géométrie Grist manquante complétée à la sauvegarde si nécessaire.
* Les étiquettes de l’aperçu OpenLayers utilisent ``overflow: true`` pour rester visibles
  lorsque le texte dépasse la largeur du polygone ou la longueur de la ligne.
  Ce réglage est appliqué au style OpenLayers après lecture du SLD.

Stockage et lecture des SLD
---------------------------

.. code-block:: json

   {
     "mviewer_instance": "https://sig.example.org/mviewer/",
     "conf_path_from_mviewer": "apps/store/"
   }

* Les styles générés utilisent SLD 1.0.0 par défaut. Le contenu SLD saisi manuellement conserve sa version à la sauvegarde.
* URL publique : ``mviewer_instance`` + ``conf_path_from_mviewer``.
* Pour les couches WMS, la sauvegarde inscrit une URL SLD absolue dans le XML, résolue depuis ``mviewer_instance``, afin que GeoServer puisse charger le fichier. Les couches CSV conservent le chemin renvoyé par le backend.
* Stockage disque : ``EXPORT_CONF_FOLDER/<publisher>/<id>/styles`` ; doit correspondre au stockage exposé par mviewer.
* Lecture Studio : ``api/styles/<id>?filename=<nom>.sld``, avec contrôle de l’organisation propriétaire.
* Sauvegarde Studio : les utilisateurs anonymes peuvent enregistrer les fichiers SLD et JSON
  d’une carte de leur organisation. Sans en-tête ``sec-org``, le backend utilise ``DEFAULT_ORG``.
  Les cartes des autres organisations restent inaccessibles.
* Backend 404 : repli vers l’URL complète mviewer, via ``app_conf.proxy`` si configuré.
* Backend 401, 403 ou 500 : erreur sans repli.
* SLD externe : URL résolue depuis mviewer, proxy général pour une origine distante si configuré.
* Échec de lecture ou réponse HTML : bandeau persistant et bouton « Réinitialiser le style ».
  Le style vierge remplace le style enregistré uniquement à la sauvegarde ; restaurer le SLD pour conserver l’ancien.

.. note::

   Sauvegarde : SLD puis JSON avec le même identifiant. Après succès du JSON, seule cette paire est conservée
   dans le dossier ``styles`` de la carte, toutes couches confondues.
   Un XML référençant un ancien fichier supprimé ne peut plus le charger, même avec le repli mviewer.

Édition avancée du SLD
----------------------

Dans « Style personnalisé », le mode avancé affiche un accordéon « Editeur de contenu SLD »,
replié par défaut et placé après l’aperçu en dernière position.
Il partage le composant ``js/components/xmlEditor/xmlEditor.js`` avec la fenêtre
``mod-xmleditor`` : numéros de ligne, défilement synchronisé et indentation par Tab.

* Le SLD généré par le formulaire est affiché avec indentation.
* La saisie actualise la carte après une pause de 300 ms, sans enregistrer de fichier.
* Une erreur XML ou SLD conserve la saisie et le dernier aperçu valide ; elle empêche
  l’enregistrement du style jusqu’à correction.
* La sauvegarde conserve exactement le SLD saisi, y compris les options propres au serveur.
  Le JSON associé contient le style GeoStyler lu et ``studioConfiguration`` pour restaurer
  le formulaire et le code lors de la réouverture.
* Toute modification du formulaire graphique, y compris des étiquettes, régénère le SLD
  et remplace les modifications manuelles. Désactiver le mode avancé masque seulement
  l’éditeur ; le code saisi reste utilisé pour l’aperçu et la sauvegarde.

L’aperçu WMS applique directement le SLD sur le serveur cartographique.
L’aperçu vectoriel utilise les fonctionnalités SLD prises en charge par le moteur de
prévisualisation ; les options propres à GeoServer sont conservées dans le fichier publié.
