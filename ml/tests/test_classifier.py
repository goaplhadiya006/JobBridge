import csv
import json
import tempfile
import unittest
from pathlib import Path

import config
from datasets import build_dataset
from evaluation import metrics as M
from preprocessing.classifier_text import prepare_text, skill_token
from services.classifier_service import ResumeClassifier
from services.skill_extractor import SkillExtractor
from tests.sample_resumes import FRESHER, NON_TECH, STRONG
from training import pipeline as P

EXTRACTOR = SkillExtractor.from_files()


class MetricsTests(unittest.TestCase):
    def test_hand_computed_example(self):
        y_true = ["a", "a", "a", "b", "b", "c"]
        y_pred = ["a", "a", "b", "b", "b", "a"]
        m = M.compute(y_true, y_pred, ["a", "b", "c"])
        self.assertAlmostEqual(m["accuracy"], 4 / 6)
        self.assertEqual(m["confusion_matrix"], [[2, 1, 0], [0, 2, 0], [1, 0, 0]])
        self.assertAlmostEqual(m["per_class"]["a"]["precision"], 2 / 3)  # 2 of the 3 predicted "a" are right
        self.assertAlmostEqual(m["per_class"]["a"]["recall"], 2 / 3)
        self.assertAlmostEqual(m["per_class"]["b"]["precision"], 2 / 3)
        self.assertAlmostEqual(m["per_class"]["b"]["recall"], 1.0)
        self.assertEqual(m["per_class"]["c"]["f1"], 0.0)
        self.assertAlmostEqual(m["macro"]["f1"], (2 / 3 + 0.8 + 0) / 3)
        self.assertIn(("c", "a", 1), M.top_confusions(m))


class DatasetTests(unittest.TestCase):
    def test_generator_is_deterministic_and_covers_every_category(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d, "a.csv"), Path(d, "b.csv")
            build_dataset.build(a, 5, 1, 0.0, 0.5, False, 0.15)
            build_dataset.build(b, 5, 1, 0.0, 0.5, False, 0.15)
            self.assertEqual(a.read_text(), b.read_text())
            with a.open(encoding="utf-8") as fh:
                labels = {r["label"] for r in csv.DictReader(fh)}
        self.assertEqual(labels, set(build_dataset.ROLES))

    def test_bundled_holdout_shares_no_resume_with_training_data(self):
        train, hold = P.load_dataset(config.TRAIN_DATASET), P.load_dataset(config.HOLDOUT_DATASET)
        self.assertFalse(set(train["text"].map(P.text_hash)) & set(hold["text"].map(P.text_hash)))
        # the reserved sentence templates must never appear in the training file
        for role in build_dataset.ROLES.values():
            for project in role["projects"][-build_dataset.HELD_OUT:]:
                self.assertNotIn(project, "\n".join(train["text"]))

    def test_split_is_stratified_reproducible_and_disjoint(self):
        df = P.load_dataset(config.TRAIN_DATASET)
        tr1, te1 = P.split(df)
        tr2, te2 = P.split(df)
        self.assertEqual(list(te1.index), list(te2.index))
        self.assertFalse(set(tr1.index) & set(te1.index))
        self.assertEqual(set(te1["label"].value_counts()), {26})

    def test_loader_rejects_bad_files(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(FileNotFoundError):
                P.load_dataset(Path(d, "missing.csv"))
            bad = Path(d, "bad.csv"); bad.write_text("body,category\nx,y\n")
            with self.assertRaisesRegex(ValueError, "'text' and 'label'"):
                P.load_dataset(bad)
            tiny = Path(d, "tiny.csv")
            tiny.write_text("text,label\n" + "\n".join(f'"resume number {i} with enough words to count as text here",a' for i in range(3)) + "\n")
            with self.assertRaisesRegex(ValueError, "at least"):
                P.load_dataset(tiny)


class PrepareTextTests(unittest.TestCase):
    def test_removes_contact_details_and_numbers_and_adds_skill_tokens(self):
        out = prepare_text("Jane Doe jane.doe@example.com +91 98765 43210 https://github.com/jane\nWorks with Node.js and C++ since 2019", EXTRACTOR)
        self.assertNotIn("example.com", out)
        self.assertNotIn("98765", out)
        self.assertNotIn("2019", out)
        self.assertIn(skill_token("Node.js"), out)
        self.assertIn(skill_token("C++"), out)
        self.assertNotEqual(skill_token("C++"), skill_token("C"))


class ClassifierTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)
        df = P.load_dataset(config.TRAIN_DATASET)
        df["prepared"] = P.prepare(df, EXTRACTOR)
        train, test = P.split(df)
        vec = P.build_vectorizer()
        clf = P.build_classifier(10.0).fit(vec.fit_transform(train["prepared"]), train["label"])
        P.write_model_files(cls.dir, vec, clf, {"model_version": "test-model", "labels": sorted(df["label"].unique()), "trained_at": "now", "dataset": {"name": "resumes.csv", "kind": "test"}}, [])
        cls.clf = ResumeClassifier(EXTRACTOR, cls.dir)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_loads_and_predicts_with_the_expected_shape(self):
        self.assertTrue(self.clf.available)
        self.assertEqual(len(self.clf.labels), 10)
        r = self.clf.predict(NON_TECH)
        self.assertEqual(r["predicted"], "HR")
        self.assertEqual(r["top"][0]["label"], r["predicted"])
        self.assertEqual(r["confidence"], r["top"][0]["probability"])
        self.assertEqual(len(r["top"]), 3)
        self.assertLessEqual(sum(t["probability"] for t in r["top"]), 1.0001)
        self.assertEqual(r["top"], sorted(r["top"], key=lambda t: -t["probability"]))
        self.assertEqual(r["model_version"], "test-model")
        self.assertTrue({"recruitment", "payroll"} & set(r["evidence"]))

    def test_obvious_resumes_are_classified_sensibly(self):
        self.assertEqual(self.clf.predict(FRESHER)["predicted"], "Software Developer")
        seo = "SEO specialist running Google Ads and Facebook Ads campaigns, content marketing, email marketing and social media marketing. Tracked results in Google Analytics and grew organic traffic."
        self.assertEqual(self.clf.predict(seo)["predicted"], "Digital Marketing")

    def test_unclear_resumes_are_flagged_low_confidence(self):
        mixed = self.clf.predict(STRONG)  # backend + data + devops resume spans several categories
        self.assertTrue(mixed["low_confidence"] or mixed["confidence"] < 0.8)
        nonsense = self.clf.predict("lorem ipsum dolor sit amet consectetur adipiscing elit " * 8)
        self.assertTrue(nonsense["low_confidence"])

    def test_batch_prediction_matches_single(self):
        self.assertEqual(self.clf.predict_labels([NON_TECH, FRESHER]), [self.clf.predict(NON_TECH)["predicted"], self.clf.predict(FRESHER)["predicted"]])

    def test_prediction_is_deterministic(self):
        self.assertEqual(self.clf.predict(STRONG), self.clf.predict(STRONG))

    def test_unavailable_without_model_files(self):
        with tempfile.TemporaryDirectory() as d:
            c = ResumeClassifier(EXTRACTOR, Path(d))
        self.assertFalse(c.available)
        self.assertIn("train.py", c.reason)
        self.assertEqual(c.info()["available"], False)
        with self.assertRaises(RuntimeError):
            c.predict(NON_TECH)

    def test_refuses_a_model_file_that_changed_after_training(self):
        with tempfile.TemporaryDirectory() as d:
            copy = Path(d)
            for f in self.dir.iterdir():
                (copy / f.name).write_bytes(f.read_bytes())
            (copy / config.CLASSIFIER_FILE).write_bytes((copy / config.CLASSIFIER_FILE).read_bytes() + b"tampered")
            c = ResumeClassifier(EXTRACTOR, copy)
        self.assertFalse(c.available)
        self.assertIn("checksum", c.reason)

    def test_metadata_records_checksums(self):
        meta = json.loads((self.dir / config.CLASSIFIER_META_FILE).read_text())
        self.assertEqual(set(meta["files"]), {"classifier_sha256", "vectorizer_sha256"})


if __name__ == "__main__":
    unittest.main()
